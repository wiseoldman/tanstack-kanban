import { count, eq } from "drizzle-orm";

// Relative `.ts` imports so Node can load this file directly, like the
// queries that use it.
import type { Db } from "../../db.ts";
import { card } from "../cards/schema.ts";
import { cardComment } from "../comments/schema.ts";
import { label } from "../labels/schema.ts";
import type { TemplateContents } from "../templates/builtin.ts";
import { template } from "../templates/schema.ts";
import { type Holder, heldBy, ownedBy } from "./holder.ts";
import { LIMITS, type Limited, limitError } from "./limits.ts";
import { board, boardColumn } from "./schema.ts";

// Every create calls one of these before it writes, and they throw
// `limitError` when it would pass a limit. The count and the write are two
// statements with no transaction, so creates at the same moment can end a few
// over; the next one is refused.

/** Throws unless the User can have one more Board, or Template. */
export async function checkUserHasRoom(
	db: Db,
	ownerId: string,
	what: "boards" | "templates",
): Promise<void> {
	const table = what === "boards" ? board : template;
	const used = await db.$count(table, eq(table.ownerId, ownerId));
	checkFits(what, used, 1);
}

/** Throws unless the Board or Template can have one more Column, or Label. */
export async function checkHolderHasRoom(
	db: Db,
	holder: Holder,
	what: "columns" | "labels",
): Promise<void> {
	const table = what === "columns" ? boardColumn : label;
	checkFits(what, await db.$count(table, heldBy(table, holder)), 1);
}

/** Throws unless the User can have `adding` more Cards. */
export async function checkRoomForCards(
	db: Db,
	ownerId: string,
	adding = 1,
): Promise<void> {
	if (adding === 0) return;
	const [row] = await db
		.select({ used: count() })
		.from(card)
		.innerJoin(boardColumn, eq(card.columnId, boardColumn.id))
		.where(ownedBy(boardColumn, ownerId));
	checkFits("cards", row?.used ?? 0, adding);
}

/** Throws unless the User can have one more comment. */
export async function checkRoomForComment(
	db: Db,
	userId: string,
): Promise<void> {
	const used = await db.$count(cardComment, eq(cardComment.userId, userId));
	checkFits("comments", used, 1);
}

/**
 * Throws unless the User can have one more Board, or Template, with a copy
 * of `contents` on it.
 */
export async function checkRoomForCopy(
	db: Db,
	ownerId: string,
	what: "boards" | "templates",
	contents: TemplateContents,
): Promise<void> {
	checkFits("columns", 0, contents.columns.length);
	checkFits("labels", 0, contents.labels.length);
	await checkUserHasRoom(db, ownerId, what);
	const cards = contents.columns.reduce((n, c) => n + c.cards.length, 0);
	await checkRoomForCards(db, ownerId, cards);
}

function checkFits(what: Limited, used: number, adding: number): void {
	if (used + adding > LIMITS[what]) throw limitError(what);
}
