import { createServerFn } from "@tanstack/react-start";

import { getDb } from "#/db";
import { requireUser } from "#/features/auth/auth.functions";

import { addComment, deleteComment, editComment } from "./queries";

/**
 * Posts a comment on a Card on one of the signed-in User's Boards. Rejects
 * with "Not found" when the Card is missing or someone else's, the same for
 * both.
 */
export const addCommentFn = createServerFn({ method: "POST" })
	.middleware([requireUser])
	.validator((input: { cardId: string; body: string }) => ({
		cardId: String(input.cardId),
		body: String(input.body),
	}))
	.handler(async ({ context, data }) => {
		const added = await addComment(
			await getDb(),
			context.user.id,
			data.cardId,
			data.body,
		);
		if (!added) throw new Error("Not found");
	});

/**
 * Changes the text of one of the signed-in User's comments. Rejects with "Not
 * found" when it is missing or someone else's, the same for both.
 */
export const editCommentFn = createServerFn({ method: "POST" })
	.middleware([requireUser])
	.validator((input: { commentId: string; body: string }) => ({
		commentId: String(input.commentId),
		body: String(input.body),
	}))
	.handler(async ({ context, data }) => {
		const edited = await editComment(
			await getDb(),
			context.user.id,
			data.commentId,
			data.body,
		);
		if (!edited) throw new Error("Not found");
	});

/** Deletes one of the signed-in User's comments; rejects like `editCommentFn`. */
export const deleteCommentFn = createServerFn({ method: "POST" })
	.middleware([requireUser])
	.validator((input: { commentId: string }) => ({
		commentId: String(input.commentId),
	}))
	.handler(async ({ context, data }) => {
		const deleted = await deleteComment(
			await getDb(),
			context.user.id,
			data.commentId,
		);
		if (!deleted) throw new Error("Not found");
	});
