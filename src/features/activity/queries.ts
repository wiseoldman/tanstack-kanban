import { and, desc, eq, lt, sql } from "drizzle-orm";
import { unionAll } from "drizzle-orm/pg-core";

// Relative `.ts` imports so Node can load this file directly, like the Card
// queries.
import type { Db } from "../../db.ts";
import { user } from "../auth/schema.ts";
import { isUuid } from "../board/holder.ts";
import { board } from "../board/schema.ts";
import { card } from "../cards/schema.ts";
import { cardComment } from "../comments/schema.ts";
import type {
	ActivityKind,
	ActivityLine,
	ActivityPage,
	ActivityShow,
} from "./activity-line.ts";
import { cardActivity } from "./schema.ts";

/** How many lines load at a time. */
const PAGE_SIZE = 50;

/**
 * The newest lines of the User's Card, or with `before` (a page's `older`) the
 * next older ones: its activity, its comments, or both, as `show` says. The
 * last line of the activity is that the Card was created. Description changes
 * directly after one another in the activity are one line, with the newest
 * time. Undefined when the Card is missing, not theirs or on a Template.
 */
export async function listActivity(
	db: Db,
	ownerId: string,
	cardId: string,
	show: ActivityShow,
	before?: number,
): Promise<ActivityPage | undefined> {
	if (!isUuid(cardId)) return undefined;
	if (before !== undefined && !Number.isSafeInteger(before)) return undefined;

	const [found] = await db
		.select({ createdAt: card.createdAt, ownerName: user.name })
		.from(card)
		.innerJoin(board, eq(card.boardId, board.id))
		.innerJoin(user, eq(board.ownerId, user.id))
		.where(and(eq(card.id, cardId), eq(board.ownerId, ownerId)));
	if (!found) return undefined;

	// Looks at all of the Card's rows before picking a page, or a page could
	// start with a description change that the one before it already showed.
	const changes = db
		.select({
			id: cardActivity.id,
			userId: cardActivity.userId,
			kind: cardActivity.kind,
			from: cardActivity.from,
			to: cardActivity.to,
			createdAt: cardActivity.createdAt,
			repeated: sql<boolean>`${cardActivity.kind} = 'description' and
				(lead((${cardActivity.kind}, ${cardActivity.userId})) over (order by ${cardActivity.id}))
				is not distinct from (${cardActivity.kind}, ${cardActivity.userId})`.as(
				"repeated",
			),
		})
		.from(cardActivity)
		.where(eq(cardActivity.cardId, cardId))
		.as("changes");
	const activity = db
		.select({
			id: changes.id,
			userId: changes.userId,
			kind: sql<ActivityKind | "comment">`${changes.kind}`.as("kind"),
			from: changes.from,
			to: changes.to,
			createdAt: changes.createdAt,
			edited: sql<boolean>`false`.as("edited"),
		})
		.from(changes)
		.where(sql`not ${changes.repeated}`);
	const comments = db
		.select({
			id: cardComment.id,
			userId: cardComment.userId,
			kind: sql<ActivityKind | "comment">`'comment'`.as("kind"),
			from: sql<string | null>`null`.as("from_value"),
			to: sql<string | null>`${cardComment.body}`.as("to_value"),
			createdAt: cardComment.createdAt,
			edited:
				sql<boolean>`${cardComment.updatedAt} <> ${cardComment.createdAt}`.as(
					"edited",
				),
		})
		.from(cardComment)
		.where(eq(cardComment.cardId, cardId));
	// Both tables take their ids from one sequence, so an id is a place among
	// the lines of both.
	const lines = (
		show === "all"
			? unionAll(activity, comments)
			: show === "comments"
				? comments
				: activity
	).as("lines");
	const rows = await db
		.select({
			id: lines.id,
			kind: lines.kind,
			userName: user.name,
			from: lines.from,
			to: lines.to,
			at: lines.createdAt,
			edited: lines.edited,
		})
		.from(lines)
		.innerJoin(user, eq(lines.userId, user.id))
		.where(before === undefined ? undefined : lt(lines.id, before))
		.orderBy(desc(lines.id))
		// One more, to know whether there are older ones.
		.limit(PAGE_SIZE + 1);

	const page: ActivityLine[] = rows
		.slice(0, PAGE_SIZE)
		.map((row) => ({ ...row, id: String(row.id) }));
	const last = rows[PAGE_SIZE - 1];
	const hasCreated = show !== "comments";
	if (last && (hasCreated || rows.length > PAGE_SIZE)) {
		return { lines: page, older: last.id };
	}
	if (hasCreated) {
		// Only its User can add a Card to a Board, so they created it.
		page.push({
			id: "created",
			kind: "created",
			userName: found.ownerName,
			from: null,
			to: null,
			at: found.createdAt,
			edited: false,
		});
	}
	return { lines: page, older: null };
}
