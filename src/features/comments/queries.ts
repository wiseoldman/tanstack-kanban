import { and, eq, sql } from "drizzle-orm";

// Relative `.ts` imports so Node can load this file directly, like the Card
// queries.
import type { Db } from "../../db.ts";
import { isUuid } from "../board/holder.ts";
import { checkRoomForComment } from "../board/limit-checks.ts";
import { board } from "../board/schema.ts";
import { card } from "../cards/schema.ts";
import { refuseNullCharacter } from "../errors/null-character.ts";
import { PlannedError } from "../errors/planned-error.ts";
import {
	COMMENT_MAX_LENGTH,
	cleanComment,
	isBlankComment,
} from "./comment-text.ts";
import { cardComment } from "./schema.ts";

/**
 * Posts a comment, in Markdown, on the User's Card, and returns its id.
 * Undefined when the Card is missing, not theirs or on a Template. A blank
 * comment, one over COMMENT_MAX_LENGTH, and one more than the User can have
 * (board/limits.ts) throw. `listActivity` reads them.
 */
export async function addComment(
	db: Db,
	ownerId: string,
	cardId: string,
	markdown: string,
): Promise<{ id: number } | undefined> {
	const body = commentBody(markdown);
	if (!isUuid(cardId)) return undefined;
	const [found] = await db
		.select({ id: card.id })
		.from(card)
		.innerJoin(board, eq(card.boardId, board.id))
		.where(and(eq(card.id, cardId), eq(board.ownerId, ownerId)));
	if (!found) return undefined;
	await checkRoomForComment(db, ownerId);
	const [added] = await db
		.insert(cardComment)
		.values({ cardId, userId: ownerId, body })
		.returning({ id: cardComment.id });
	return added;
}

/**
 * Changes the text of the User's comment, by the rules of `addComment`, and
 * marks it edited unless the text is what it was. False when the comment is
 * missing or someone else's.
 */
export async function editComment(
	db: Db,
	ownerId: string,
	commentId: string,
	markdown: string,
): Promise<boolean> {
	const body = commentBody(markdown);
	const edited = await db
		.update(cardComment)
		.set({
			body,
			// The database's clock, as for `created_at`: that they differ is what
			// tells that a comment was edited.
			updatedAt: sql`case when ${cardComment.body} = ${body} then ${cardComment.updatedAt} else now() end`,
		})
		.where(ownComment(ownerId, commentId))
		.returning({ id: cardComment.id });
	return edited.length > 0;
}

/**
 * Deletes the User's comment for good. False when it is missing or someone
 * else's.
 */
export async function deleteComment(
	db: Db,
	ownerId: string,
	commentId: string,
): Promise<boolean> {
	const deleted = await db
		.delete(cardComment)
		.where(ownComment(ownerId, commentId))
		.returning({ id: cardComment.id });
	return deleted.length > 0;
}

/** The comment with this id, if the User wrote it. */
function ownComment(ownerId: string, commentId: string) {
	const id = /^\d+$/.test(commentId) ? Number(commentId) : Number.NaN;
	// Anything else as an id would make Postgres throw.
	if (!Number.isSafeInteger(id)) return sql`false`;
	return and(eq(cardComment.id, id), eq(cardComment.userId, ownerId));
}

function commentBody(markdown: string): string {
	const body = cleanComment(markdown);
	if (body.length > COMMENT_MAX_LENGTH) {
		throw new PlannedError(
			`A comment can have at most ${COMMENT_MAX_LENGTH.toLocaleString("en")} characters`,
		);
	}
	if (isBlankComment(body)) throw new PlannedError("A comment can't be blank");
	refuseNullCharacter(body, "A comment");
	return body;
}
