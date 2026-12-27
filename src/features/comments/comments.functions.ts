import { createServerFn } from "@tanstack/react-start";

import { getDb } from "#/db";
import { requireUser } from "#/features/auth/auth.functions";

import { addComment } from "./queries";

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
