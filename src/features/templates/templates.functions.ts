import { createServerFn } from "@tanstack/react-start";

import { getDb } from "#/db";
import { requireUser } from "#/features/auth/auth.functions";

import { createBoardFromTemplate } from "./queries";

/**
 * Creates a Board for the User with a copy of a built-in Template, from the
 * New dialog or a Template's preview. Rejects with "Not found" when there is
 * no built-in Template with that id.
 */
export const createBoardFromTemplateFn = createServerFn({ method: "POST" })
	.middleware([requireUser])
	.validator((input: { name: string; templateId: string }) => ({
		name: String(input.name),
		templateId: String(input.templateId),
	}))
	.handler(async ({ context, data }) => {
		const created = await createBoardFromTemplate(
			await getDb(),
			context.user.id,
			data,
		);
		if (!created) throw new Error("Not found");
		return created;
	});
