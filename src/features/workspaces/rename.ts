import { and, eq } from "drizzle-orm";

import type { Db } from "../../db.ts";
import { BOARD_NAME_MAX_LENGTH } from "../board/board-name.ts";
import { isUuid } from "../board/holder.ts";
import { cleanName } from "../board/queries.ts";
import { workspace } from "./schema.ts";

/**
 * Renames one of the User's Workspaces by the Board name rules, which it
 * throws on. False if it is missing or not theirs.
 */
export async function renameWorkspace(
	db: Db,
	ownerId: string,
	workspaceId: string,
	name: string,
): Promise<boolean> {
	const clean = cleanName(name, "Workspace", BOARD_NAME_MAX_LENGTH);
	if (!isUuid(workspaceId)) return false;
	const renamed = await db
		.update(workspace)
		.set({ name: clean })
		.where(and(eq(workspace.id, workspaceId), eq(workspace.ownerId, ownerId)))
		.returning({ id: workspace.id });
	return renamed.length > 0;
}
