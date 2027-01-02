import { createServerFn } from "@tanstack/react-start";

import { getDb } from "#/db";
import { requireUser } from "#/features/auth/auth.functions";
import { PlannedError } from "#/features/errors/planned-error";

import { renameWorkspace } from "./rename";

/** Renames the Workspace. Someone else's rejects like a missing one. */
export const renameWorkspaceFn = createServerFn({ method: "POST" })
	.middleware([requireUser])
	.validator((input: { workspaceId: string; name: string }) => ({
		workspaceId: String(input.workspaceId),
		name: String(input.name),
	}))
	.handler(async ({ context, data }) => {
		const renamed = await renameWorkspace(
			await getDb(),
			context.user.id,
			data.workspaceId,
			data.name,
		);
		if (!renamed) throw new PlannedError("Not found");
	});
