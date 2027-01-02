import { createServerFn } from "@tanstack/react-start";

import { getDb } from "#/db";
import { requireUser } from "#/features/auth/auth.functions";

import { createWorkspace, listWorkspaces } from "./queries";

/**
 * The User's Workspaces, oldest first, making their "Personal" one if they
 * have none.
 */
export const getWorkspaces = createServerFn({ method: "GET" })
	.middleware([requireUser])
	.handler(async ({ context }) => {
		const all = await listWorkspaces(await getDb(), context.user.id);
		return all.map(({ id, name }) => ({ id, name }));
	});

/** A new, empty Workspace from the switcher's Create workspace. */
export const createWorkspaceFn = createServerFn({ method: "POST" })
	.middleware([requireUser])
	.validator((input: { name: string }) => ({ name: String(input.name) }))
	.handler(async ({ context, data }) => {
		const { id, name } = await createWorkspace(
			await getDb(),
			context.user.id,
			data,
		);
		return { id, name };
	});
