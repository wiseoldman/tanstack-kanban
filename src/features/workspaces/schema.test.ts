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

describe("the migration that requires a Workspace", () => {
	it("puts what has none in its owner's oldest Workspace, making Personal where there is none, and refuses null from then on", async () => {
		const db = drizzle();
		opened.push(db);
		const before = migrationsBefore("0016_workspace_required");
		folders.push(before);
		await migrate(db, { migrationsFolder: before });
		await db.execute(
			sql`INSERT INTO "user" ("id", "name", "email") VALUES ('ada', 'Ada', 'ada@example.test'), ('bob', 'Bob', 'bob@example.test'), ('cyd', 'Cyd', 'cyd@example.test')`,
		);
		// Ada's oldest is inserted last, so insert order can't pick it.
		await db.execute(
			sql`INSERT INTO "workspace" ("id", "name", "owner_id", "created_at") VALUES
				('00000000-0000-0000-0000-000000000002', 'Newer', 'ada', '2027-01-02'),
				('00000000-0000-0000-0000-000000000001', 'Older', 'ada', '2027-01-01')`,
		);
		await db.execute(
			sql`INSERT INTO "board" ("name", "owner_id", "key", "workspace_id") VALUES
				('Garden', 'ada', 'GAR', NULL),
				('Work', 'ada', 'WOR', '00000000-0000-0000-0000-000000000002'),
				('Home', 'bob', 'HOM', NULL)`,
		);
		await db.execute(
			sql`INSERT INTO "template" ("name", "owner_id") VALUES ('Sprint', 'ada'), ('Chores', 'bob')`,
		);

		await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });

		const { rows: held } = await db.execute(
			sql`SELECT h."name", w."name" AS "workspace", w."owner_id" FROM (
				SELECT "name", "workspace_id" FROM "board"
				UNION ALL SELECT "name", "workspace_id" FROM "template"
			) h JOIN "workspace" w ON w."id" = h."workspace_id" ORDER BY h."name"`,
		);
		expect(held).toEqual([
			{ name: "Chores", workspace: "Personal", owner_id: "bob" },
			{ name: "Garden", workspace: "Older", owner_id: "ada" },
			{ name: "Home", workspace: "Personal", owner_id: "bob" },
			{ name: "Sprint", workspace: "Older", owner_id: "ada" },
			{ name: "Work", workspace: "Newer", owner_id: "ada" },
		]);
		// Nobody else gets one here: `defaultWorkspace` makes Cyd's when needed.
		const { rows: owners } = await db.execute(
			sql`SELECT "owner_id", count(*)::int AS "n" FROM "workspace" GROUP BY "owner_id" ORDER BY "owner_id"`,
		);
		expect(owners).toEqual([
			{ owner_id: "ada", n: 2 },
			{ owner_id: "bob", n: 1 },
		]);
		for (const insert of [
			sql`INSERT INTO "board" ("name", "owner_id", "key") VALUES ('Late', 'ada', 'LAT')`,
			sql`INSERT INTO "template" ("name", "owner_id") VALUES ('Late', 'ada')`,
		]) {
			await expect(db.execute(insert)).rejects.toMatchObject({
				cause: { code: "23502", column: "workspace_id" },
			});
		}
	});
});
