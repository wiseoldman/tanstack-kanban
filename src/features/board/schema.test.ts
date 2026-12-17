// @vitest-environment node
import {
	cpSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterEach, describe, expect, it } from "vitest";

import { type Db, MIGRATIONS_FOLDER, openMemoryDb } from "#/db";

import { board } from "./schema";

const opened: { $client: { close(): Promise<void> } }[] = [];
const folders: string[] = [];
afterEach(async () => {
	await Promise.all(opened.splice(0).map((db) => db.$client.close()));
	for (const folder of folders.splice(0)) {
		rmSync(folder, { recursive: true, force: true });
	}
});

/** The migration that makes the Board owner required. */
const CONTRACT_MIGRATION = "0008_board_owner_required";
/** Postgres `not_null_violation`, which Drizzle wraps as the error's cause. */
const NOT_NULL = { cause: { code: "23502" } };

/** Inserts a Board with no owner straight in SQL, past the Drizzle types. */
function insertOwnerlessBoard(db: Db) {
	return db.execute(sql`INSERT INTO "board" ("name") VALUES ('Orphan')`);
}

/**
 * A copy of the migrations folder that stops before `tag`, standing in for a
 * database deployed by the release before that migration.
 */
function migrationsBefore(tag: string): string {
	const folder = mkdtempSync(join(tmpdir(), "kanban-migrations-"));
	folders.push(folder);
	cpSync(MIGRATIONS_FOLDER, folder, { recursive: true });
	const journalPath = join(folder, "meta", "_journal.json");
	const journal = JSON.parse(readFileSync(journalPath, "utf8"));
	const cut = journal.entries.findIndex((e: { tag: string }) => e.tag === tag);
	if (cut < 0) throw new Error(`No migration ${tag} in the journal`);
	journal.entries = journal.entries.slice(0, cut);
	writeFileSync(journalPath, JSON.stringify(journal));
	return folder;
}

describe("Board owner", () => {
	it("is required: the database refuses a Board without one", async () => {
		const db = await openMemoryDb();

		await expect(insertOwnerlessBoard(db)).rejects.toMatchObject(NOT_NULL);
	});

	it("can be made required on a database seeded by the release before", async () => {
		const client = drizzle();
		opened.push(client);
		const db = client as unknown as Db;
		await migrate(client, {
			migrationsFolder: migrationsBefore(CONTRACT_MIGRATION),
		});
		// Plain SQL, not today's seed: today's queries read columns that later
		// migrations add (#209), which that release's database doesn't have.
		await db.execute(
			sql`INSERT INTO "user" ("id", "name", "email") VALUES ('ada', 'Ada', 'ada@example.test')`,
		);
		await db.execute(
			sql`INSERT INTO "board" ("name", "owner_id") VALUES ('Garden', 'ada'), ('Home', 'ada')`,
		);

		await migrate(client, { migrationsFolder: MIGRATIONS_FOLDER });

		const owners = await db.select({ ownerId: board.ownerId }).from(board);
		expect(owners).toEqual([{ ownerId: "ada" }, { ownerId: "ada" }]);
		await expect(insertOwnerlessBoard(db)).rejects.toMatchObject(NOT_NULL);
	});
});
