// @vitest-environment node
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterEach, describe, expect, it } from "vitest";

import { MIGRATIONS_FOLDER } from "#/db";

import { migrationsBefore, removeMigrationsCopy } from "./migrations-testing";

const opened: { $client: { close(): Promise<void> } }[] = [];
const folders: string[] = [];
afterEach(async () => {
	await Promise.all(opened.splice(0).map((db) => db.$client.close()));
	for (const folder of folders.splice(0)) removeMigrationsCopy(folder);
});

describe("the Workspaces migration", () => {
	it("gives every User a Personal Workspace holding all their Boards and Templates", async () => {
		const db = drizzle();
		opened.push(db);
		const before = migrationsBefore("0015_workspaces");
		folders.push(before);
		await migrate(db, { migrationsFolder: before });
		// Plain SQL: today's queries read columns that this database lacks.
		await db.execute(
			sql`INSERT INTO "user" ("id", "name", "email") VALUES ('ada', 'Ada', 'ada@example.test'), ('bob', 'Bob', 'bob@example.test'), ('cyd', 'Cyd', 'cyd@example.test')`,
		);
		await db.execute(
			sql`INSERT INTO "board" ("name", "owner_id", "key", "archived_at") VALUES ('Garden', 'ada', 'GAR', NULL), ('Old', 'ada', 'OLD', now()), ('Home', 'bob', 'HOM', NULL)`,
		);
		await db.execute(
			sql`INSERT INTO "template" ("name", "owner_id") VALUES ('Sprint', 'ada')`,
		);

		await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });

		const { rows: workspaces } = await db.execute(
			sql`SELECT "owner_id", "name" FROM "workspace" ORDER BY "owner_id"`,
		);
		expect(workspaces).toEqual([
			{ owner_id: "ada", name: "Personal" },
			{ owner_id: "bob", name: "Personal" },
			{ owner_id: "cyd", name: "Personal" },
		]);
		const { rows: held } = await db.execute(
			sql`SELECT h."name", w."owner_id" FROM (
				SELECT "name", "workspace_id" FROM "board"
				UNION ALL SELECT "name", "workspace_id" FROM "template"
			) h LEFT JOIN "workspace" w ON w."id" = h."workspace_id" ORDER BY h."name"`,
		);
		expect(held).toEqual([
			{ name: "Garden", owner_id: "ada" },
			{ name: "Home", owner_id: "bob" },
			{ name: "Old", owner_id: "ada" },
			{ name: "Sprint", owner_id: "ada" },
		]);
	});
});
