import { and, asc, eq, inArray, or, type SQLWrapper, sql } from "drizzle-orm";

// Relative `.ts` imports so Node can load this file directly, like the
// Board queries it builds on.
import type { Db } from "../../db.ts";
import { recordActivity } from "../activity/record.ts";
import {
	type Holder,
	heldBy,
	holderOf,
	isUuid,
	ownedBy,
	ownsHolder,
} from "../board/holder.ts";
import { checkHolderHasRoom } from "../board/limit-checks.ts";
import { boardColumn } from "../board/schema.ts";
import { card } from "../cards/schema.ts";
import { refuseNullCharacter } from "../errors/null-character.ts";
import { PlannedError } from "../errors/planned-error.ts";
import {
	isLabelColor,
	LABEL_NAME_MAX_LENGTH,
	type LabelColor,
} from "./label-text.ts";
import { cardLabel, type Label, label } from "./schema.ts";

// Every query takes the signed-in User's id and touches only Labels on that
// User's Boards and Templates: another User's Label behaves exactly like a
// missing one. Like the Board queries, none uses a transaction.

/**
 * The Labels of a Board or Template by name: [] when it is missing or not
 * the User's.
 */
export async function listLabels(
	db: Db,
	ownerId: string,
	holder: Holder,
): Promise<Label[]> {
	if (!(await ownsHolder(db, ownerId, holder))) return [];
	return db
		.select()
		.from(label)
		.where(heldBy(label, holder))
		.orderBy(...labelOrder);
}

/**
 * A new Label on the User's Board or Template, or undefined when it is
 * missing or not theirs. Names are trimmed; blank ones, ones over
 * LABEL_NAME_MAX_LENGTH, ones it already has (in any case) and colours
 * outside LABEL_COLORS throw, and so does one Label more than it can have
 * (board/limits.ts).
 */
export async function createLabel(
	db: Db,
	ownerId: string,
	holder: Holder,
	values: { name: string; color: LabelColor },
): Promise<Label | undefined> {
	const name = labelName(values.name);
	const color = labelColor(values.color);
	if (!(await ownsHolder(db, ownerId, holder))) return undefined;
	await assertNameFree(db, holder, name);
	await checkHolderHasRoom(db, holder, "labels");
	const [created] = await db
		.insert(label)
		.values({ ...holder, name, color })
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
		await assertNameFree(db, holderOf(found), changes.name, found.id);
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
		.where(and(eq(label.id, labelId), ownedBy(label, ownerId)))
		.returning({ id: label.id });
	return deleted.length > 0;
}

/**
 * Which of the Cards of a Board or Template carry which of its Labels: []
 * when it is missing or not the User's.
 */
export async function listCardLabels(
	db: Db,
	ownerId: string,
	holder: Holder,
): Promise<Array<{ cardId: string; labelId: string }>> {
	if (!(await ownsHolder(db, ownerId, holder))) return [];
	return db
		.select({ cardId: cardLabel.cardId, labelId: cardLabel.labelId })
		.from(cardLabel)
		.innerJoin(label, eq(cardLabel.labelId, label.id))
		.where(heldBy(label, holder))
		.orderBy(...labelOrder, cardLabel.cardId);
}

/**
 * Puts the Label on the Card, and says whether it is there now. False when
 * either is missing or not the User's, or the Label belongs to another Board
 * or Template than the Card's. On a Board, a Label that wasn't there yet is
 * recorded in the Card's activity, in the same statement.
 */
export async function addCardLabel(
	db: Db,
	ownerId: string,
	cardId: string,
	labelId: string,
): Promise<boolean> {
	if (!(await sameHolder(db, ownerId, cardId, labelId))) return false;
	const added = db
		.insert(cardLabel)
		.values({ cardId, labelId })
		.onConflictDoNothing()
		.returning();
	await saveTick(db, ownerId, "label-added", added);
	return true;
}

/**
 * Takes the Label off the Card, and says whether both are the User's (it is
 * true when the Card didn't carry the Label). Recorded like `addCardLabel`.
 */
export async function removeCardLabel(
	db: Db,
	ownerId: string,
	cardId: string,
	labelId: string,
): Promise<boolean> {
	if (!(await sameHolder(db, ownerId, cardId, labelId))) return false;
	const removed = db
		.delete(cardLabel)
		.where(and(eq(cardLabel.cardId, cardId), eq(cardLabel.labelId, labelId)))
		.returning();
	await saveTick(db, ownerId, "label-removed", removed);
	return true;
}

/**
 * Runs `write`, which returns the `card_label` row it added or removed, if
 * any, and records that row in the Card's activity when it is on a Board.
 */
async function saveTick(
	db: Db,
	ownerId: string,
	kind: "label-added" | "label-removed",
	write: SQLWrapper,
): Promise<void> {
	const name = sql`${label.name}`;
	await db.execute(
		sql`with ticked as ${write} ${recordActivity(ownerId, [
			{
				kind,
				cardId: sql`ticked.card_id`,
				...(kind === "label-added" ? { to: name } : { from: name }),
				source: sql`ticked inner join ${label} on ${label.id} = ticked.label_id`,
				where: sql`${label.boardId} is not null`,
			},
		])}`,
	);
}

/**
 * True when every one of these Labels is on the Board or Template (with
 * none, true). The caller checks that it is the User's.
 */
export async function allLabelsOn(
	db: Db,
	holder: Holder,
	labelIds: ReadonlyArray<string>,
): Promise<boolean> {
	const unique = [...new Set(labelIds)];
	if (unique.length === 0) return true;
	if (!unique.every(isUuid)) return false;
	const found = await db
		.select({ id: label.id })
		.from(label)
		.where(and(heldBy(label, holder), inArray(label.id, unique)));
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
		.where(and(eq(label.id, labelId), ownedBy(label, ownerId)));
	return found;
}

/**
 * True when the Card and the Label are both on the same one of the User's
 * Boards or Templates.
 */
async function sameHolder(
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
		.innerJoin(
			label,
			or(
				eq(label.boardId, boardColumn.boardId),
				eq(label.templateId, boardColumn.templateId),
			),
		)
		.where(
			and(
				eq(card.id, cardId),
				eq(label.id, labelId),
				ownedBy(boardColumn, ownerId),
			),
		);
	return found !== undefined;
}

const labelOrder = [sql`lower(${label.name}) collate "C"`, asc(label.id)];

/**
 * Throws when the Board or Template has a Label with this name, whatever its
 * case.
 */
async function assertNameFree(
	db: Db,
	holder: Holder,
	name: string,
	exceptId?: string,
): Promise<void> {
	const [taken] = await db
		.select({ id: label.id })
		.from(label)
		.where(
			and(heldBy(label, holder), sql`lower(${label.name}) = lower(${name})`),
		);
	if (taken && taken.id !== exceptId) {
		const where = "boardId" in holder ? "board" : "template";
		throw new PlannedError(`This ${where} already has a label named “${name}”`);
	}
}

/** Trimmed; throws when blank, too long or with a null character. */
function labelName(raw: string): string {
	const name = raw.trim();
	if (!name) throw new PlannedError("A Label needs a name");
	if (name.length > LABEL_NAME_MAX_LENGTH) {
		throw new PlannedError(
			`A Label name is at most ${LABEL_NAME_MAX_LENGTH} characters`,
		);
	}
	refuseNullCharacter(name, "A Label name");
	return name;
}

/** Throws unless it is one of LABEL_COLORS. */
function labelColor(raw: unknown): LabelColor {
	if (!isLabelColor(raw))
		throw new PlannedError(`“${String(raw)}” isn't a Label colour`);
	return raw;
}
