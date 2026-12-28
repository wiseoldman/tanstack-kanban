import { createServerFn } from "@tanstack/react-start";

import { getDb } from "#/db";
import { requireUser } from "#/features/auth/auth.functions";

import type { ActivityShow } from "./activity-line";
import { parseActivityTab } from "./activity-tab";
import { listActivity } from "./queries";

/**
 * Some lines of the activity of a Card on one of the signed-in User's Boards,
 * its comments, or both, as `show` says, newest first: the newest ones, or with
 * `before` the next older ones. Rejects with "Not found" when the Card is
 * missing or someone else's, the same for both.
 */
export const getActivity = createServerFn({ method: "GET" })
	.middleware([requireUser])
	.validator(
		(input: { cardId: string; show: ActivityShow; before?: number }) => ({
			cardId: String(input.cardId),
			show: parseActivityTab(input.show),
			before: input.before === undefined ? undefined : Number(input.before),
		}),
	)
	.handler(async ({ context, data }) => {
		const page = await listActivity(
			await getDb(),
			context.user.id,
			data.cardId,
			data.show,
			data.before,
		);
		if (!page) throw new Error("Not found");
		return page;
	});
