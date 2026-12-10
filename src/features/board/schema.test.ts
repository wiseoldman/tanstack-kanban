// @vitest-environment node
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterEach, describe, expect, it } from "vitest";

import { type Db, MIGRATIONS_FOLDER, openMemoryDb } from "#/db";

import { SEED_USER, seed } from "../../../scripts/seed.ts";
import { board } from "./schema";

const opened: { $client: { close(): Promise<void> } }[] = [];
afterEach(async () => {
	await Promise.all(opened.splice(0).map((db) => db.$client.close()));
});

/** Inserts a Board with no owner straight in SQL, past the Drizzle types. */
function insertOwnerlessBoard(db: Db) {
	return db.execute(sql`INSERT INTO "board" ("name") VALUES ('Orphan')`);
}

/**
 * A copy of the migrations folder without the newest migration, standing in
 * for a database deployed by the release before it.
 */
function migrationsBeforeLatest(): string {
	const folder = mkdtempSync(join(tmpdir(), "kanban-migrations-"));
	cpSync(MIGRATIONS_FOLDER, folder, { recursive: true });
	const journalPath = join(folder, "meta", "_journal.json");
	const journal = JSON.parse(readFileSync(journalPath, "utf8"));
	journal.entries = journal.entries.slice(0, -1);
	writeFileSync(journalPath, JSON.stringify(journal));
	return folder;
}

describe("Board owner", () => {
	it("is required: the database refuses a Board without one", async () => {
		const db = await openMemoryDb();

		await expect(insertOwnerlessBoard(db)).rejects.toThrow();
	});

	it("can be made required on a database seeded by the release before", async () => {
		const client = drizzle();
		opened.push(client);
		const db = client as unknown as Db;
		await migrate(client, { migrationsFolder: migrationsBeforeLatest() });
		const seeded = await seed(db);

		await migrate(client, { migrationsFolder: MIGRATIONS_FOLDER });

		const owners = await db.select({ ownerId: board.ownerId }).from(board);
		expect(owners).toHaveLength(seeded);
		expect(owners.every((b) => b.ownerId === SEED_USER.id)).toBe(true);
		await expect(insertOwnerlessBoard(db)).rejects.toThrow();
	});
});
