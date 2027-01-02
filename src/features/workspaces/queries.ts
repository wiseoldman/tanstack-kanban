import { and, asc, eq, isNull, or, type SQL, sql } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";

// Relative `.ts` imports so Node can load this file directly, like the Board
// queries that use it.
import type { Db } from "../../db.ts";
import { BOARD_NAME_MAX_LENGTH } from "../board/board-name.ts";
import { isUuid } from "../board/holder.ts";
import { cleanName } from "../board/queries.ts";
import { type Workspace, workspace } from "./schema.ts";

// Every query takes the signed-in User's id and touches only that User's
// Workspaces: another User's behaves exactly like a missing one.

/** The name of the Workspace every User starts with. */
const DEFAULT_WORKSPACE_NAME = "Personal";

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

/** The User's Workspaces, oldest first: at least one. */
export async function listWorkspaces(
	db: Db,
	ownerId: string,
): Promise<Workspace[]> {
	await defaultWorkspace(db, ownerId);
	return db
		.select()
		.from(workspace)
		.where(eq(workspace.ownerId, ownerId))
		.orderBy(asc(workspace.createdAt), asc(workspace.createdSeq));
}

/**
 * A new, empty Workspace for the User. Names follow a Board's rules and may
 * repeat, and there is no limit on how many a User has.
 */
export async function createWorkspace(
	db: Db,
	ownerId: string,
	values: { name: string },
): Promise<Workspace> {
	const name = cleanName(values.name, "Workspace", BOARD_NAME_MAX_LENGTH);
	// First, or the new one would be the oldest of a User who has none yet.
	await defaultWorkspace(db, ownerId);
	const [created] = await db
		.insert(workspace)
		.values({ name, ownerId })
		.returning();
	if (!created) throw new Error("Inserting a Workspace returned no row");
	return created;
}

/**
 * The Workspace a new Board or Template goes in: the one the caller names,
 * which throws "Not found" when it is missing or not the User's, otherwise
 * their oldest.
 */
export async function targetWorkspace(
	db: Db,
	ownerId: string,
	workspaceId: string | undefined,
): Promise<Workspace> {
	if (workspaceId === undefined) return defaultWorkspace(db, ownerId);
	const found = await findWorkspace(db, ownerId, workspaceId);
	if (!found) throw new Error("Not found");
	return found;
}

/**
 * Rows whose `column` puts them in this Workspace, for a query already scoped
 * to the owner. A row with none counts as in the owner's oldest.
 */
export async function inWorkspace(
	db: Db,
	ownerId: string,
	column: PgColumn,
	workspaceId: string,
): Promise<SQL> {
	if (!isUuid(workspaceId)) return sql`false`;
	const oldest = await defaultWorkspace(db, ownerId);
	const named = eq(column, workspaceId);
	return oldest.id === workspaceId ? (or(named, isNull(column)) as SQL) : named;
}

/** The id of the Workspace a Board or Template of the User's counts as in. */
export async function workspaceIdOf(
	db: Db,
	ownerId: string,
	row: { workspaceId: string | null },
): Promise<string> {
	return row.workspaceId ?? (await defaultWorkspace(db, ownerId)).id;
}
