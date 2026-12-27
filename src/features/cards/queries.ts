import {
	and,
	asc,
	eq,
	inArray,
	type SQL,
	type SQLWrapper,
	sql,
} from "drizzle-orm";

// Relative `.ts` imports so Node can load this file directly, like the
// Board queries it builds on.
import type { Db } from "../../db.ts";
import { recordActivity } from "../activity/record.ts";
import { cardIdentifier } from "../board/board-key.ts";
import {
	type Holder,
	heldBy,
	holderOf,
	isUuid,
	ownedBy,
	ownsHolder,
} from "../board/holder.ts";
import { checkRoomForCards } from "../board/limit-checks.ts";
import { keyBetween } from "../board/position.ts";
import { retryOnUniqueClash } from "../board/queries.ts";
import { board, boardColumn } from "../board/schema.ts";
import { refuseNullCharacter } from "../errors/null-character.ts";
import { PlannedError } from "../errors/planned-error.ts";
import { allLabelsOn } from "../labels/queries.ts";
import { cardLabel } from "../labels/schema.ts";
import {
	CARD_DESCRIPTION_MAX_LENGTH,
	CARD_TITLE_MAX_LENGTH,
} from "./card-text.ts";
import { type Card, type CardChanges, card } from "./schema.ts";

// Every query takes the signed-in User's id and touches only Cards in the
// Columns of that User's Boards and Templates: another User's Card behaves
// exactly like a missing one. Like the Board queries, none uses a transaction.

/**
 * A Card with its Card identifier (`KEY-N`, GLOSSARY.md), or null on a
 * Template, or while its Board has no key or it has no number.
 */
export type IdentifiedCard = Card & { identifier: string | null };

/**
 * The Cards of a Board or Template, Column by Column in the Columns' order,
 * and in order within each, each with its identifier: [] when it is missing
 * or not the User's.
 */
export async function listCards(
	db: Db,
	ownerId: string,
	holder: Holder,
): Promise<IdentifiedCard[]> {
	if (!(await ownsHolder(db, ownerId, holder))) return [];
	const rows = await db
		.select({ card, key: board.key })
		.from(card)
		.innerJoin(boardColumn, eq(card.columnId, boardColumn.id))
		.leftJoin(board, eq(card.boardId, board.id))
		.where(heldBy(boardColumn, holder))
		.orderBy(
			sql`${boardColumn.position} collate "C"`,
			sql`${card.position} collate "C"`,
			card.id,
		);
	return rows.map((row) => ({
		...row.card,
		identifier: cardIdentifier(row.key, row.card.number),
	}));
}

/**
 * A new Card at the bottom of the User's Column, with its description, due
 * date and the Labels in `labelIds`, or undefined when the Column is missing or not
 * theirs, or a Label isn't on the Column's Board or Template. Titles are
 * trimmed and may repeat; blank ones, ones over CARD_TITLE_MAX_LENGTH, and
 * descriptions over CARD_DESCRIPTION_MAX_LENGTH throw, and so does an
 * invalid due date, any due date on a Template, or one Card more than the
 * User can have (board/limits.ts). On a Board, the Card
 * takes the Board's next number. The Card, its number and its Labels are
 * written in one statement, so either all of it is saved or none of it.
 */
export async function addCard(
	db: Db,
	ownerId: string,
	columnId: string,
	values: {
		title: string;
		description?: string;
		labelIds?: string[];
		dueOn?: string | null;
	},
): Promise<Card | undefined> {
	const title = cardTitle(values.title);
	const description = cardDescription(values.description ?? "");
	const labelIds = [...new Set(values.labelIds ?? [])];
	const dueOn = cardDueDate(values.dueOn ?? null);
	const holder = await ownedColumnHolder(db, ownerId, columnId);
	if (!holder) return undefined;
	if (dueOn && !("boardId" in holder))
		throw new PlannedError(NO_DUE_DATE_ON_TEMPLATE);
	if (!(await allLabelsOn(db, holder, labelIds))) return undefined;
	await checkRoomForCards(db, ownerId);
	return retryOnUniqueClash(POSITION_KEYS, async () => {
		const [last] = await db
			.select({ position: card.position })
			.from(card)
			.where(eq(card.columnId, columnId))
			.orderBy(sql`${card.position} collate "C" desc`)
			.limit(1);
		// On a Board, bump its counter in the same statement and take the new
		// value: the row lock makes two adds at once wait for each other, so
		// they get different numbers, and a failed insert undoes the bump.
		const boardId = "boardId" in holder ? holder.boardId : null;
		const numbered = boardId
			? db.$with("numbered").as(
					db
						.update(board)
						// Set to itself: a new Card isn't a change to the Board.
						.set({
							lastCardNumber: sql`${board.lastCardNumber} + 1`,
							updatedAt: sql`${board.updatedAt}`,
						})
						.where(eq(board.id, boardId))
						.returning({ lastCardNumber: board.lastCardNumber }),
				)
			: undefined;
		const number: SQL | null = numbered
			? sql`(select ${numbered.lastCardNumber} from ${numbered})`
			: null;
		const inserted = db.$with("inserted").as(
			db
				.insert(card)
				.values({
					columnId,
					boardId,
					number,
					title,
					description,
					dueOn,
					position: keyBetween(last?.position ?? null, null),
				})
				.returning(),
		);
		const before = numbered ? [numbered, inserted] : [inserted];
		if (labelIds.length === 0) {
			const [created] = await db
				.with(...before)
				.select()
				.from(inserted);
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
		const [created] = await db
			.with(...before, tagged)
			.select()
			.from(inserted);
		return created;
	});
}

/**
 * The User's Card with a new title, description or due date, or undefined
 * when it is missing or not theirs. Titles and due dates follow `addCard`'s
 * rules, and null clears the due date; a description is Markdown kept as given, at
 * most CARD_DESCRIPTION_MAX_LENGTH long. On a Board, what really changed is
 * recorded in the Card's activity, in the same statement.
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
	if (values.dueOn !== undefined) changes.dueOn = cardDueDate(values.dueOn);
	if (!isUuid(cardId)) return undefined;
	if (Object.keys(changes).length === 0) {
		return findCard(db, ownerId, cardId);
	}
	if (changes.dueOn) {
		// A Card never moves between a Board and a Template, so this still
		// holds when the update runs.
		const current = await findCard(db, ownerId, cardId);
		if (!current) return undefined;
		if (current.boardId === null)
			throw new PlannedError(NO_DUE_DATE_ON_TEMPLATE);
	}
	// Locked, so what the lines say it was is what this statement replaces.
	const old = db.$with("old").as(
		db
			.select({
				id: card.id,
				title: card.title,
				description: card.description,
				dueOn: card.dueOn,
			})
			.from(card)
			.where(ownedCard(ownerId, cardId))
			.for("update"),
	);
	const updated = db
		.$with("updated")
		.as(
			db
				.update(card)
				.set(changes)
				.where(sql`${card.id} = (select ${old.id} from ${old})`)
				.returning(),
		);
	const shared = {
		cardId: sql`${updated.id}`,
		source: sql`${updated} inner join ${old} on ${updated.id} = ${old.id}`,
	};
	const changed = (now: SQLWrapper, before: SQLWrapper) =>
		sql`${updated.boardId} is not null and ${now} is distinct from ${before}`;
	const recorded = db.$with("recorded", {}).as(
		recordActivity(ownerId, [
			{
				...shared,
				kind: "title",
				from: sql`${old.title}`,
				to: sql`${updated.title}`,
				where: changed(updated.title, old.title),
			},
			{
				...shared,
				kind: "description",
				where: changed(updated.description, old.description),
			},
			{
				...shared,
				kind: "due-date",
				from: sql`${old.dueOn}`,
				to: sql`${updated.dueOn}`,
				where: changed(updated.dueOn, old.dueOn),
			},
		]),
	);
	const [saved] = await db.with(old, updated, recorded).select().from(updated);
	return saved;
}

/**
 * Moves the User's Card into `toColumnId`, so it is at `toIndex` (from 0)
 * among that Column's Cards, clamped to the ends. The Column may be the
 * Card's own or another on the same Board or Template. Writes only the moved
 * Card, and nothing at all when it is already there. On a Board, a move to
 * another Column is recorded in the Card's activity, in the same statement.
 * Undefined when the Card or the Column is missing, not theirs, or the Column
 * is on another Board or Template.
 */
export async function moveCard(
	db: Db,
	ownerId: string,
	cardId: string,
	toColumnId: string,
	toIndex: number,
): Promise<Card | undefined> {
	if (!isUuid(cardId) || !isUuid(toColumnId)) return undefined;
	return retryOnUniqueClash(POSITION_KEYS, async () => {
		const [found] = await db
			.select({
				card,
				boardId: boardColumn.boardId,
				templateId: boardColumn.templateId,
			})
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
					heldBy(boardColumn, holderOf(found)),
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
		// Locked, as in `updateCard`.
		const old = db
			.$with("old")
			.as(
				db
					.select({ id: card.id, columnId: card.columnId })
					.from(card)
					.where(eq(card.id, cardId))
					.for("update"),
			);
		const updated = db.$with("updated").as(
			db
				.update(card)
				.set({ columnId: toColumnId, position: keyBetween(before, after) })
				.where(sql`${card.id} = (select ${old.id} from ${old})`)
				.returning(),
		);
		const nameOf = (columnId: SQLWrapper) =>
			sql`(select ${boardColumn.name} from ${boardColumn} where ${boardColumn.id} = ${columnId})`;
		const recorded = db.$with("recorded", {}).as(
			recordActivity(ownerId, [
				{
					kind: "column",
					cardId: sql`${updated.id}`,
					from: nameOf(old.columnId),
					to: nameOf(updated.columnId),
					source: sql`${updated} inner join ${old} on ${updated.id} = ${old.id}`,
					where: sql`${updated.boardId} is not null and ${updated.columnId} <> ${old.columnId}`,
				},
			]),
		);
		const [saved] = await db
			.with(old, updated, recorded)
			.select()
			.from(updated);
		return saved;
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

const NO_DUE_DATE_ON_TEMPLATE = "A Card on a Template can't have a due date";

const POSITION_KEYS = ["card_column_id_position_key"];

// Byte order, whatever the database's default collation (board/position.ts).
// The id breaks a tie, which the unique constraint should make impossible.
const cardOrder = [sql`${card.position} collate "C"`, asc(card.id)];

/** The User's Columns: those on one of their Boards or Templates. */
function ownedColumnIds(ownerId: string) {
	return sql`(select ${boardColumn.id} from ${boardColumn} where ${ownedBy(boardColumn, ownerId)})`;
}

/** The Card with this id, if it is in one of the User's Columns. */
function ownedCard(ownerId: string, cardId: string) {
	return and(
		eq(card.id, cardId),
		inArray(card.columnId, ownedColumnIds(ownerId)),
	);
}

/**
 * The Column's Board or Template, when the Column is on one of the User's
 * Boards or Templates.
 */
async function ownedColumnHolder(
	db: Db,
	ownerId: string,
	columnId: string,
): Promise<Holder | undefined> {
	if (!isUuid(columnId)) return undefined;
	const [found] = await db
		.select({
			boardId: boardColumn.boardId,
			templateId: boardColumn.templateId,
		})
		.from(boardColumn)
		.where(and(eq(boardColumn.id, columnId), ownedBy(boardColumn, ownerId)));
	return found && holderOf(found);
}

/** Trimmed; throws when blank, too long or with a null character. */
function cardTitle(raw: string): string {
	const title = raw.trim();
	if (!title) throw new PlannedError("A Card needs a title");
	if (title.length > CARD_TITLE_MAX_LENGTH) {
		throw new PlannedError(
			`A Card title is at most ${CARD_TITLE_MAX_LENGTH} characters`,
		);
	}
	refuseNullCharacter(title, "A Card title");
	return title;
}

/** As typed; throws when too long or with a null character. */
function cardDescription(raw: string): string {
	if (raw.length > CARD_DESCRIPTION_MAX_LENGTH) {
		throw new PlannedError(
			`A Card description is at most ${CARD_DESCRIPTION_MAX_LENGTH} characters`,
		);
	}
	refuseNullCharacter(raw, "A Card description");
	return raw;
}

/** As given; throws when it isn't a real day written "YYYY-MM-DD". */
function cardDueDate(raw: string | null): string | null {
	if (raw === null) return null;
	const day = new Date(`${raw}T00:00:00Z`);
	// The round trip catches days that don't exist, like 31 April, which
	// `Date` would move into the next month.
	const real =
		/^\d{4}-\d{2}-\d{2}$/.test(raw) &&
		// Postgres has no year 0, which `Date` accepts.
		!raw.startsWith("0000-") &&
		!Number.isNaN(day.getTime()) &&
		day.toISOString().startsWith(raw);
	if (!real) throw new PlannedError("A due date must be a valid date");
	return raw;
}
