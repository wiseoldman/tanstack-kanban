import { and, asc, eq, inArray, sql } from "drizzle-orm";

// Relative `.ts` imports so Node can load this file directly, like the
// Board queries it builds on.
import type { Db } from "../../db.ts";
import { keyBetween } from "../board/position.ts";
import { findBoard, isUuid, retryOnTakenPosition } from "../board/queries.ts";
import { board, boardColumn } from "../board/schema.ts";
import { cardLabel, label } from "../labels/schema.ts";
import {
	CARD_DESCRIPTION_MAX_LENGTH,
	CARD_TITLE_MAX_LENGTH,
} from "./card-text.ts";
import { type Card, type CardChanges, card } from "./schema.ts";

// Every query takes the signed-in User's id and touches only Cards in the
// Columns of that User's Boards: another User's Card behaves exactly like a
// missing one. Like the Board queries, none uses a transaction.

/**
 * The Board's Cards, Column by Column in the Columns' order, and in order
 * within each: [] when the Board is missing or not the User's.
 */
export async function listCards(
	db: Db,
	ownerId: string,
	boardId: string,
): Promise<Card[]> {
	if (!(await findBoard(db, ownerId, boardId))) return [];
	const rows = await db
		.select({ card })
		.from(card)
		.innerJoin(boardColumn, eq(card.columnId, boardColumn.id))
		.where(eq(boardColumn.boardId, boardId))
		.orderBy(
			sql`${boardColumn.position} collate "C"`,
			sql`${card.position} collate "C"`,
			card.id,
		);
	return rows.map((row) => row.card);
}

/**
 * A new Card at the bottom of the User's Column, with its description and
 * the Labels in `labelIds`, or undefined when the Column is missing or not
 * theirs, or a Label isn't on the Column's Board. Titles are trimmed and may
 * repeat; blank ones, ones over CARD_TITLE_MAX_LENGTH, and descriptions over
 * CARD_DESCRIPTION_MAX_LENGTH throw. The Card and its Labels are written in
 * one statement, so either all of it is saved or none of it.
 */
export async function addCard(
	db: Db,
	ownerId: string,
	columnId: string,
	values: { title: string; description?: string; labelIds?: string[] },
): Promise<Card | undefined> {
	const title = cardTitle(values.title);
	const description = cardDescription(values.description ?? "");
	const labelIds = [...new Set(values.labelIds ?? [])];
	const boardId = await ownedColumnBoard(db, ownerId, columnId);
	if (!boardId) return undefined;
	if (!(await allOnBoard(db, boardId, labelIds))) return undefined;
	return retryOnTakenPosition(POSITION_KEY, async () => {
		const [last] = await db
			.select({ position: card.position })
			.from(card)
			.where(eq(card.columnId, columnId))
			.orderBy(sql`${card.position} collate "C" desc`)
			.limit(1);
		const inserted = db.$with("inserted").as(
			db
				.insert(card)
				.values({
					columnId,
					title,
					description,
					position: keyBetween(last?.position ?? null, null),
				})
				.returning(),
		);
		if (labelIds.length === 0) {
			const [created] = await db.with(inserted).select().from(inserted);
			return created;
		}
		// The Labels go in from a second CTE of the same statement, which
		// Postgres runs as one: Neon over HTTP has no transactions.
		const tagged = db.$with("tagged").as(
			db.insert(cardLabel).select(
				db
					.select({
						cardId: inserted.id,
						labelId: sql`unnest(array[${sql.join(
							labelIds.map((id) => sql`${id}`),
							sql`, `,
						)}]::uuid[])`.as("label_id"),
					})
					.from(inserted),
			),
		);
		const [created] = await db.with(inserted, tagged).select().from(inserted);
		return created;
	});
}

/**
 * The User's Card with a new title, description or both, or undefined when
 * it is missing or not theirs. Titles follow `addCard`'s rules; a
 * description is plain text kept as typed, at most
 * CARD_DESCRIPTION_MAX_LENGTH long.
 */
export async function updateCard(
	db: Db,
	ownerId: string,
	cardId: string,
	values: CardChanges,
): Promise<Card | undefined> {
	const changes: CardChanges = {};
	if (values.title !== undefined) changes.title = cardTitle(values.title);
	if (values.description !== undefined) {
		changes.description = cardDescription(values.description);
	}
	if (!isUuid(cardId)) return undefined;
	if (Object.keys(changes).length === 0) {
		return findCard(db, ownerId, cardId);
	}
	const [updated] = await db
		.update(card)
		.set(changes)
		.where(ownedCard(ownerId, cardId))
		.returning();
	return updated;
}

/**
 * Moves the User's Card into `toColumnId`, so it is at `toIndex` (from 0)
 * among that Column's Cards, clamped to the ends. The Column may be the
 * Card's own or another on the same Board. Writes only the moved Card, and
 * nothing at all when it is already there. Undefined when the Card or the
 * Column is missing, not theirs, or the Column is on another Board.
 */
export async function moveCard(
	db: Db,
	ownerId: string,
	cardId: string,
	toColumnId: string,
	toIndex: number,
): Promise<Card | undefined> {
	if (!isUuid(cardId) || !isUuid(toColumnId)) return undefined;
	return retryOnTakenPosition(POSITION_KEY, async () => {
		const [found] = await db
			.select({ card, boardId: boardColumn.boardId })
			.from(card)
			.innerJoin(boardColumn, eq(card.columnId, boardColumn.id))
			.where(ownedCard(ownerId, cardId));
		if (!found) return undefined;
		const moved = found.card;
		const [target] = await db
			.select({ id: boardColumn.id })
			.from(boardColumn)
			.where(
				and(
					eq(boardColumn.id, toColumnId),
					eq(boardColumn.boardId, found.boardId),
				),
			);
		if (!target) return undefined;
		const others = (
			await db
				.select()
				.from(card)
				.where(eq(card.columnId, toColumnId))
				.orderBy(...cardOrder)
		).filter((c) => c.id !== cardId);
		const at = Math.max(0, Math.min(Math.trunc(toIndex) || 0, others.length));
		const before = others[at - 1]?.position ?? null;
		const after = others[at]?.position ?? null;
		const inPlace =
			moved.columnId === toColumnId &&
			(before === null || before < moved.position) &&
			(after === null || moved.position < after);
		if (inPlace) return moved;
		const [updated] = await db
			.update(card)
			.set({ columnId: toColumnId, position: keyBetween(before, after) })
			.where(eq(card.id, cardId))
			.returning();
		return updated;
	});
}

/** The User's Card with this id, or undefined if it is missing or not theirs. */
export async function findCard(
	db: Db,
	ownerId: string,
	cardId: string,
): Promise<Card | undefined> {
	if (!isUuid(cardId)) return undefined;
	const [found] = await db
		.select()
		.from(card)
		.where(ownedCard(ownerId, cardId));
	return found;
}

/** Deletes the User's Card for good, and says whether there was one to delete. */
export async function deleteCard(
	db: Db,
	ownerId: string,
	cardId: string,
): Promise<boolean> {
	if (!isUuid(cardId)) return false;
	const deleted = await db
		.delete(card)
		.where(ownedCard(ownerId, cardId))
		.returning({ id: card.id });
	return deleted.length > 0;
}

const POSITION_KEY = "card_column_id_position_key";

// Byte order, whatever the database's default collation (board/position.ts).
// The id breaks a tie, which the unique constraint should make impossible.
const cardOrder = [sql`${card.position} collate "C"`, asc(card.id)];

/** The User's Columns: those on one of their Boards. */
function ownedColumnIds(ownerId: string) {
	return sql`(select ${boardColumn.id} from ${boardColumn} join ${board} on ${board.id} = ${boardColumn.boardId} where ${board.ownerId} = ${ownerId})`;
}

/** The Card with this id, if it is in one of the User's Columns. */
function ownedCard(ownerId: string, cardId: string) {
	return and(
		eq(card.id, cardId),
		inArray(card.columnId, ownedColumnIds(ownerId)),
	);
}

/** The Column's Board, when the Column is on one of the User's Boards. */
async function ownedColumnBoard(
	db: Db,
	ownerId: string,
	columnId: string,
): Promise<string | undefined> {
	if (!isUuid(columnId)) return undefined;
	const [found] = await db
		.select({ boardId: boardColumn.boardId })
		.from(boardColumn)
		.where(
			and(
				eq(boardColumn.id, columnId),
				inArray(boardColumn.id, ownedColumnIds(ownerId)),
			),
		);
	return found?.boardId;
}

/** True when every one of these Labels is on the Board. */
async function allOnBoard(
	db: Db,
	boardId: string,
	labelIds: ReadonlyArray<string>,
): Promise<boolean> {
	if (labelIds.length === 0) return true;
	if (!labelIds.every(isUuid)) return false;
	const found = await db
		.select({ id: label.id })
		.from(label)
		.where(and(eq(label.boardId, boardId), inArray(label.id, [...labelIds])));
	return found.length === labelIds.length;
}

/** Trimmed; throws when blank or too long. */
function cardTitle(raw: string): string {
	const title = raw.trim();
	if (!title) throw new Error("A Card needs a title");
	if (title.length > CARD_TITLE_MAX_LENGTH) {
		throw new Error(
			`A Card title is at most ${CARD_TITLE_MAX_LENGTH} characters`,
		);
	}
	return title;
}

/** As typed; throws when too long. */
function cardDescription(raw: string): string {
	if (raw.length > CARD_DESCRIPTION_MAX_LENGTH) {
		throw new Error(
			`A Card description is at most ${CARD_DESCRIPTION_MAX_LENGTH} characters`,
		);
	}
	return raw;
}
