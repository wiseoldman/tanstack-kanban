import { and, desc, eq, lt, sql } from "drizzle-orm";

// Relative `.ts` imports so Node can load this file directly, like the Card
// queries.
import type { Db } from "../../db.ts";
import { user } from "../auth/schema.ts";
import { isUuid } from "../board/holder.ts";
import { board } from "../board/schema.ts";
import { card } from "../cards/schema.ts";
import type { ActivityLine, ActivityPage } from "./activity-line.ts";
import { cardActivity } from "./schema.ts";

/** How many lines load at a time. */
const PAGE_SIZE = 50;

/**
 * The newest lines of the activity of the User's Card, or with `before` (a
 * page's `older`) the next older ones. The last line of all is that the Card
 * was created. Description changes directly after one another are one line,
 * with the newest time. Undefined when the Card is missing, not theirs or on
 * a Template.
 */
export async function listActivity(
	db: Db,
	ownerId: string,
	cardId: string,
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
	const lines = db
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
		.as("lines");
	const rows = await db
		.select({
			id: lines.id,
			kind: lines.kind,
			userName: user.name,
			from: lines.from,
			to: lines.to,
			at: lines.createdAt,
		})
		.from(lines)
		.innerJoin(user, eq(lines.userId, user.id))
		.where(
			and(
				sql`not ${lines.repeated}`,
				before === undefined ? undefined : lt(lines.id, before),
			),
		)
		.orderBy(desc(lines.id))
		.limit(PAGE_SIZE);

	const page: ActivityLine[] = rows.map((row) => ({
		...row,
		id: String(row.id),
	}));
	// After a full page there is always at least one more: "created".
	const last = rows[PAGE_SIZE - 1];
	if (last) return { lines: page, older: last.id };
	// Only its User can add a Card to a Board, so they created it.
	page.push({
		id: "created",
		kind: "created",
		userName: found.ownerName,
		from: null,
		to: null,
		at: found.createdAt,
	});
	return { lines: page, older: null };
}
