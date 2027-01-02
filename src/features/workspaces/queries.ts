import { and, asc, eq, sql } from "drizzle-orm";

// Relative `.ts` imports so Node can load this file directly, like the Board
// queries that use it.
import type { Db } from "../../db.ts";
import { isUuid } from "../board/holder.ts";
import { type Workspace, workspace } from "./schema.ts";

// Every query takes the signed-in User's id and touches only that User's
// Workspaces: another User's behaves exactly like a missing one.

/** The name of the Workspace every User starts with. */
export const DEFAULT_WORKSPACE_NAME = "Personal";

/**
 * The User's oldest Workspace, making their "Personal" one if they have none:
 * a User made by code from before Workspaces (#360) gets it when first
 * needed. A Board or Template with no Workspace counts as in this one.
 */
export async function defaultWorkspace(
	db: Db,
	ownerId: string,
): Promise<Workspace> {
	const oldest = async () => {
		const [found] = await db
			.select()
			.from(workspace)
			.where(eq(workspace.ownerId, ownerId))
			.orderBy(asc(workspace.createdAt), asc(workspace.createdSeq))
			.limit(1);
		return found;
	};
	const found = await oldest();
	if (found) return found;
	// The id comes from the User's, as in the migration that made the first
	// ones (drizzle/0015_workspaces.sql), so two requests at once insert the
	// same row and only one lands. No transaction: Neon over HTTP has none.
	await db
		.insert(workspace)
		.values({
			id: sql`md5(${`workspace:${ownerId}`})::uuid`,
			name: DEFAULT_WORKSPACE_NAME,
			ownerId,
		})
		.onConflictDoNothing({ target: workspace.id });
	const made = await oldest();
	if (!made) throw new Error("Inserting a Workspace left the User with none");
	return made;
}

/** The User's Workspace with this id, or undefined if it is missing or not theirs. */
export async function findWorkspace(
	db: Db,
	ownerId: string,
	workspaceId: string,
): Promise<Workspace | undefined> {
	if (!isUuid(workspaceId)) return undefined;
	const [found] = await db
		.select()
		.from(workspace)
		.where(and(eq(workspace.id, workspaceId), eq(workspace.ownerId, ownerId)));
	return found;
}
