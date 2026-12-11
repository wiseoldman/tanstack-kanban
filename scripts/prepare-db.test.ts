// @vitest-environment node
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterEach, describe, expect, it } from "vitest";

import { type Db, MIGRATIONS_FOLDER } from "../src/db.ts";
import { listBoards } from "../src/features/board/queries.ts";
import { type DbConnection, prepareDb } from "./prepare-db.ts";
import { SEED_USER } from "./seed.ts";

const opened: { $client: { close(): Promise<void> } }[] = [];
afterEach(async () => {
	await Promise.all(opened.splice(0).map((db) => db.$client.close()));
});

/**
 * An in-memory PGlite behind the interface prepareDb uses, standing in for a
 * hosted database when `hosted` is set. `close()` only records the call, so
 * a test can still read the database afterwards.
 */
function memoryConnection({
	hosted = false,
	migrationsFolder = MIGRATIONS_FOLDER,
} = {}): DbConnection & { db: Db; closed: boolean } {
	const client = drizzle();
	opened.push(client);
	const db = client as unknown as Db;
	const connection = {
		db,
		closed: false,
		hosted: () => hosted,
		async migrate() {
			await migrate(client, { migrationsFolder });
			return "PGlite (memory)";
		},
		async getDb() {
			return db;
		},
		async close() {
			connection.closed = true;
		},
	};
	return connection;
}

/** The seed User's Boards, the only ones a seed makes. */
async function boardNames(db: Db): Promise<string[]> {
	return (await listBoards(db, SEED_USER.id)).map((b) => b.name);
}

describe("prepareDb", () => {
	it("migrates without seeding, and closes the database", async () => {
		const connection = memoryConnection();

		const report = await prepareDb({}, connection);

		expect(report).toEqual({ target: "PGlite (memory)" });
		expect(await boardNames(connection.db)).toEqual([]);
		expect(connection.closed).toBe(true);
	});

	it("migrates and then seeds the known Boards, and closes the database", async () => {
		const connection = memoryConnection();

		const report = await prepareDb({ seed: true }, connection);

		expect(report).toEqual({ target: "PGlite (memory)", seeded: 2 });
		expect(await boardNames(connection.db)).toEqual([
			"Mobile app launch",
			"Kitchen renovation",
		]);
		expect(connection.closed).toBe(true);
	});

	it("inserts no Boards when run again on a prepared database", async () => {
		const connection = memoryConnection();
		await prepareDb({ seed: true }, connection);

		const report = await prepareDb({ seed: true }, connection);

		expect(report.seeded).toBe(0);
		expect(await boardNames(connection.db)).toHaveLength(2);
	});

	it("refuses to seed a hosted database without the opt-in, before touching it", async () => {
		const connection = memoryConnection({ hosted: true });

		await expect(prepareDb({ seed: true }, connection)).rejects.toThrow(
			/hosted/,
		);

		// Not even migrated: the refusal comes before any step.
		await expect(boardNames(connection.db)).rejects.toThrow();
		expect(connection.closed).toBe(true);
	});

	it("seeds a hosted database with the opt-in", async () => {
		const connection = memoryConnection({ hosted: true });

		const report = await prepareDb(
			{ seed: true, allowHostedSeed: true },
			connection,
		);

		expect(report.seeded).toBe(2);
	});

	it("seeds a hosted database for the preview tester: their demo Boards, and no seed User", async () => {
		const connection = memoryConnection({ hosted: true });

		const report = await prepareDb(
			{ previewTester: "tester@example.test" },
			connection,
		);

		expect(report).toEqual({
			target: "PGlite (memory)",
			previewTester: { createdUser: true, boards: 2 },
		});
		expect(await boardNames(connection.db)).toEqual([]);
		expect(connection.closed).toBe(true);
	});

	it("adds nothing when the preview tester is seeded again", async () => {
		const connection = memoryConnection({ hosted: true });
		await prepareDb({ previewTester: "tester@example.test" }, connection);

		const report = await prepareDb(
			{ previewTester: "tester@example.test" },
			connection,
		);

		expect(report.previewTester).toEqual({ createdUser: false, boards: 0 });
	});

	it("refuses the full seed and the preview tester's at once, before touching the database", async () => {
		const connection = memoryConnection();

		await expect(
			prepareDb(
				{ seed: true, previewTester: "tester@example.test" },
				connection,
			),
		).rejects.toThrow(/not both/);

		await expect(boardNames(connection.db)).rejects.toThrow();
		expect(connection.closed).toBe(true);
	});

	it("migrates a hosted database without the opt-in", async () => {
		const connection = memoryConnection({ hosted: true });

		const report = await prepareDb({}, connection);

		expect(report).toEqual({ target: "PGlite (memory)" });
	});

	it("closes the database when migrating fails", async () => {
		const connection = memoryConnection({
			migrationsFolder: "no-such-migrations-folder",
		});

		await expect(prepareDb({}, connection)).rejects.toThrow();

		expect(connection.closed).toBe(true);
	});

	it("closes the database when seeding fails", async () => {
		const connection = memoryConnection();
		// Migrates nothing, so the seed finds no board table.
		connection.migrate = async () => "PGlite (memory)";

		await expect(prepareDb({ seed: true }, connection)).rejects.toThrow();

		expect(connection.closed).toBe(true);
	});
});
