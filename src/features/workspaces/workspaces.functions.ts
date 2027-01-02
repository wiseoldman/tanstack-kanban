import { createServerFn } from "@tanstack/react-start";

import { getDb } from "#/db";
import { requireUser } from "#/features/auth/auth.functions";

import { defaultWorkspace } from "./queries";

/**
 * The Workspace the sidebar shows: the User's oldest, made here if they have
 * none.
 */
export const getCurrentWorkspace = createServerFn({ method: "GET" })
	.middleware([requireUser])
	.handler(async ({ context }) => {
		const { id, name } = await defaultWorkspace(await getDb(), context.user.id);
		return { id, name };
	});
