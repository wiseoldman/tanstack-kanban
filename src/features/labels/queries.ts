import { and, asc, eq, inArray, sql } from "drizzle-orm";

// Relative `.ts` imports so Node can load this file directly, like the
// Board queries it builds on.
import type { Db } from "../../db.ts";
import { findBoard, isUuid } from "../board/queries.ts";
import { board, boardColumn } from "../board/schema.ts";
import { card } from "../cards/schema.ts";
import {
	isLabelColor,
	LABEL_NAME_MAX_LENGTH,
	type LabelColor,
} from "./label-text.ts";
import { cardLabel, type Label, label } from "./schema.ts";

// Every query takes the signed-in User's id and touches only Labels on that
// User's Boards: another User's Label behaves exactly like a missing one.
// Like the Board queries, none uses a transaction.

/** The Board's Labels by name: [] when the Board is missing or not the User's. */
export async function listLabels(
	db: Db,
	ownerId: string,
	boardId: string,
): Promise<Label[]> {
	if (!(await findBoard(db, ownerId, boardId))) return [];
	return db
		.select()
		.from(label)
		.where(eq(label.boardId, boardId))
		.orderBy(...labelOrder);
}

/**
 * A new Label on the User's Board, or undefined when the Board is missing or
 * not theirs. Names are trimmed; blank ones, ones over
 * LABEL_NAME_MAX_LENGTH, ones the Board already has (in any case) and
 * colours outside LABEL_COLORS throw.
 */
export async function createLabel(
	db: Db,
	ownerId: string,
	boardId: string,
	values: { name: string; color: LabelColor },
): Promise<Label | undefined> {
	const name = labelName(values.name);
	const color = labelColor(values.color);
	if (!(await findBoard(db, ownerId, boardId))) return undefined;
	await assertNameFree(db, boardId, name);
	const [created] = await db
		.insert(label)
		.values({ boardId, name, color })
		.returning();
	return created;
}

/**
 * The User's Label with a new name, colour or both, or undefined when it is
 * missing or not theirs. Names and colours follow `createLabel`'s rules; a
 * Label may keep its own name in another case.
 */
export async function updateLabel(
	db: Db,
	ownerId: string,
	labelId: string,
	values: { name?: string; color?: LabelColor },
): Promise<Label | undefined> {
	const changes: { name?: string; color?: LabelColor } = {};
	if (values.name !== undefined) changes.name = labelName(values.name);
	if (values.color !== undefined) changes.color = labelColor(values.color);
	const found = await findLabel(db, ownerId, labelId);
	if (!found) return undefined;
	if (Object.keys(changes).length === 0) return found;
	if (changes.name !== undefined) {
		await assertNameFree(db, found.boardId, changes.name, found.id);
	}
	const [updated] = await db
		.update(label)
		.set(changes)
		.where(eq(label.id, found.id))
		.returning();
	return updated;
}

/**
 * Deletes the User's Label for good, which takes it off every Card (the
 * foreign key cascades), and says whether there was one to delete.
 */
export async function deleteLabel(
	db: Db,
	ownerId: string,
	labelId: string,
): Promise<boolean> {
	if (!isUuid(labelId)) return false;
	const deleted = await db
		.delete(label)
		.where(
			and(
				eq(label.id, labelId),
				inArray(label.boardId, ownedBoardIds(ownerId)),
			),
		)
		.returning({ id: label.id });
	return deleted.length > 0;
}

/**
 * Which of the Board's Cards carry which of its Labels: [] when the Board is
 * missing or not the User's.
 */
export async function listCardLabels(
	db: Db,
	ownerId: string,
	boardId: string,
): Promise<Array<{ cardId: string; labelId: string }>> {
	if (!(await findBoard(db, ownerId, boardId))) return [];
	return db
		.select({ cardId: cardLabel.cardId, labelId: cardLabel.labelId })
		.from(cardLabel)
		.innerJoin(label, eq(cardLabel.labelId, label.id))
		.where(eq(label.boardId, boardId))
		.orderBy(...labelOrder, cardLabel.cardId);
}

/**
 * Puts the Label on the Card, and says whether it is there now. False when
 * either is missing or not the User's, or the Label belongs to another Board
 * than the Card's.
 */
export async function addCardLabel(
	db: Db,
	ownerId: string,
	cardId: string,
	labelId: string,
): Promise<boolean> {
	if (!(await sameBoard(db, ownerId, cardId, labelId))) return false;
	await db.insert(cardLabel).values({ cardId, labelId }).onConflictDoNothing();
	return true;
}

/**
 * Takes the Label off the Card, and says whether both are the User's (it is
 * true when the Card didn't carry the Label).
 */
export async function removeCardLabel(
	db: Db,
	ownerId: string,
	cardId: string,
	labelId: string,
): Promise<boolean> {
	if (!(await sameBoard(db, ownerId, cardId, labelId))) return false;
	await db
		.delete(cardLabel)
		.where(and(eq(cardLabel.cardId, cardId), eq(cardLabel.labelId, labelId)));
	return true;
}

/**
 * True when every one of these Labels is on the Board (with none, true). The
 * caller checks that the Board is the User's.
 */
export async function allOnBoard(
	db: Db,
	boardId: string,
	labelIds: ReadonlyArray<string>,
): Promise<boolean> {
	const unique = [...new Set(labelIds)];
	if (unique.length === 0) return true;
	if (!unique.every(isUuid)) return false;
	const found = await db
		.select({ id: label.id })
		.from(label)
		.where(and(eq(label.boardId, boardId), inArray(label.id, unique)));
	return found.length === unique.length;
}

/** The User's Label with this id, or undefined if it is missing or not theirs. */
async function findLabel(
	db: Db,
	ownerId: string,
	labelId: string,
): Promise<Label | undefined> {
	if (!isUuid(labelId)) return undefined;
	const [found] = await db
		.select()
		.from(label)
		.where(
			and(
				eq(label.id, labelId),
				inArray(label.boardId, ownedBoardIds(ownerId)),
			),
		);
	return found;
}

/** True when the Card and the Label are both on the same one of the User's Boards. */
async function sameBoard(
	db: Db,
	ownerId: string,
	cardId: string,
	labelId: string,
): Promise<boolean> {
	if (!isUuid(cardId) || !isUuid(labelId)) return false;
	const [found] = await db
		.select({ id: card.id })
		.from(card)
		.innerJoin(boardColumn, eq(card.columnId, boardColumn.id))
		.innerJoin(label, eq(label.boardId, boardColumn.boardId))
		.where(
			and(
				eq(card.id, cardId),
				eq(label.id, labelId),
				inArray(boardColumn.boardId, ownedBoardIds(ownerId)),
			),
		);
	return found !== undefined;
}

/** The User's Boards' ids. */
function ownedBoardIds(ownerId: string) {
	return sql`(select ${board.id} from ${board} where ${board.ownerId} = ${ownerId})`;
}

const labelOrder = [sql`lower(${label.name}) collate "C"`, asc(label.id)];

/** Throws when the Board has a Label with this name, whatever its case. */
async function assertNameFree(
	db: Db,
	boardId: string,
	name: string,
	exceptId?: string,
): Promise<void> {
	const [taken] = await db
		.select({ id: label.id })
		.from(label)
		.where(
			and(
				eq(label.boardId, boardId),
				sql`lower(${label.name}) = lower(${name})`,
			),
		);
	if (taken && taken.id !== exceptId) {
		throw new Error(`This board already has a label named “${name}”`);
	}
}

/** Trimmed; throws when blank or too long. */
function labelName(raw: string): string {
	const name = raw.trim();
	if (!name) throw new Error("A Label needs a name");
	if (name.length > LABEL_NAME_MAX_LENGTH) {
		throw new Error(
			`A Label name is at most ${LABEL_NAME_MAX_LENGTH} characters`,
		);
	}
	return name;
}

/** Throws unless it is one of LABEL_COLORS. */
function labelColor(raw: unknown): LabelColor {
	if (!isLabelColor(raw))
		throw new Error(`“${String(raw)}” isn't a Label colour`);
	return raw;
}
