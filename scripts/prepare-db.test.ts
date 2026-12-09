// @vitest-environment node
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterEach, describe, expect, it } from "vitest";

import { type Db, MIGRATIONS_FOLDER } from "../src/db.ts";
import { listBoards } from "../src/features/board/queries.ts";
import { type Database, prepareDb } from "./prepare-db.ts";

const LOCAL: NodeJS.ProcessEnv = {};
const HOSTED: NodeJS.ProcessEnv = {
	DATABASE_URL: "postgresql://user:secret@example.neon.tech/kanban",
};

const opened: { $client: { close(): Promise<void> } }[] = [];
afterEach(async () => {
	await Promise.all(opened.splice(0).map((db) => db.$client.close()));
});

/**
 * An in-memory PGlite behind the interface prepareDb uses. `close()` only
 * records the call, so a test can still read the database afterwards.
 */
function memoryDatabase(
	migrationsFolder = MIGRATIONS_FOLDER,
): Database & { db: Db; closed: boolean } {
	const client = drizzle();
	opened.push(client);
	const db = client as unknown as Db;
	const database = {
		db,
		closed: false,
		async migrate() {
			await migrate(client, { migrationsFolder });
			return "PGlite (memory)";
		},
		async getDb() {
			return db;
		},
		async close() {
			database.closed = true;
		},
	};
	return database;
}

async function boardNames(db: Db): Promise<string[]> {
	return (await listBoards(db)).map((b) => b.name);
}

describe("prepareDb", () => {
	it("migrates without seeding, and closes the database", async () => {
		const database = memoryDatabase();

		const report = await prepareDb({ env: LOCAL }, database);

		expect(report).toEqual({ target: "PGlite (memory)" });
		expect(await boardNames(database.db)).toEqual([]);
		expect(database.closed).toBe(true);
	});

	it("migrates and then seeds the known Boards, and closes the database", async () => {
		const database = memoryDatabase();

		const report = await prepareDb({ env: LOCAL, seed: true }, database);

		expect(report).toEqual({ target: "PGlite (memory)", seeded: 3 });
		expect(await boardNames(database.db)).toEqual([
			"Getting started",
			"Home renovation",
			"Product launch",
		]);
		expect(database.closed).toBe(true);
	});

	it("refuses to seed a hosted database without the opt-in, before touching it", async () => {
		const database = memoryDatabase();

		await expect(
			prepareDb({ env: HOSTED, seed: true }, database),
		).rejects.toThrow(/hosted/);

		// Not even migrated: the refusal comes before any step.
		await expect(boardNames(database.db)).rejects.toThrow();
		expect(database.closed).toBe(true);
	});

	it("seeds a hosted database with the opt-in", async () => {
		const database = memoryDatabase();

		const report = await prepareDb(
			{ env: HOSTED, seed: true, allowHostedSeed: true },
			database,
		);

		expect(report.seeded).toBe(3);
	});

	it("closes the database when migrating fails", async () => {
		const database = memoryDatabase("no-such-migrations-folder");

		await expect(prepareDb({ env: LOCAL }, database)).rejects.toThrow();

		expect(database.closed).toBe(true);
	});

	it("closes the database when seeding fails", async () => {
		const database = memoryDatabase();
		// Migrates nothing, so the seed finds no board table.
		database.migrate = async () => "PGlite (memory)";

		await expect(
			prepareDb({ env: LOCAL, seed: true }, database),
		).rejects.toThrow();

		expect(database.closed).toBe(true);
	});

	it("migrates a hosted database without the opt-in", async () => {
		const database = memoryDatabase();

		const report = await prepareDb({ env: HOSTED }, database);

		expect(report).toEqual({ target: "PGlite (memory)" });
	});
});
