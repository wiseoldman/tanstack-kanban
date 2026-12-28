// @vitest-environment node
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type SQL, sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
	closeDb,
	type Db,
	getDb,
	MIGRATIONS_FOLDER,
	migrateDb,
	openMemoryDb,
} from "#/db";
import { user } from "#/features/auth/schema";
import { createBoard, listBoards } from "#/features/board/queries";
import { board } from "#/features/board/schema";

// Runs against PGlite always, and against Neon when NEON_TEST_DATABASE_URL
// holds the direct (unpooled) URL of a throwaway Neon branch, such as a
// preview. On Neon the test applies the committed migrations and removes its
// probe table and migration row when it ends.
const neonUrl = process.env.NEON_TEST_DATABASE_URL;

const targets = [
	{ name: "PGlite", neon: false },
	...(neonUrl ? [{ name: "Neon", neon: true }] : []),
];

const PROBE_TABLE = "migrate_probe";
const PROBE_TAG = "9999_migrate_probe";

describe.each(targets)(
	"migrateDb on $name",
	({ neon }) => {
		let folder: string;
		let probeCreatedAt: number;

		beforeEach(async () => {
			folder = await mkdtemp(join(tmpdir(), "kanban-migrations-"));
			await cp(MIGRATIONS_FOLDER, join(folder, "migrations"), {
				recursive: true,
			});
			vi.stubEnv("VERCEL", "");
			vi.stubEnv("VERCEL_ENV", "");
			vi.stubEnv("DATABASE_URL", neon ? neonUrl : "");
			vi.stubEnv("PGLITE_DIR", join(folder, "pglite"));
			probeCreatedAt = Date.now();
		});

		afterEach(async () => {
			if (neon) {
				const db = await getDb();
				await db.execute(sql.raw(`DROP TABLE IF EXISTS "${PROBE_TABLE}"`));
				await db.execute(
					sql`DELETE FROM drizzle.__drizzle_migrations WHERE created_at = ${probeCreatedAt}`,
				);
			}
			await closeDb();
			vi.unstubAllEnvs();
			await rm(folder, { recursive: true, force: true });
			// A cold Neon compute can take longer than the 10s hook default, and
			// a probe row left behind would make the branch skip later migrations.
		}, 60_000);

		/** Adds the probe migration after the committed ones, or rewrites it. */
		async function writeProbe(secondStatement: string) {
			const migrations = join(folder, "migrations");
			const journalPath = join(migrations, "meta", "_journal.json");
			const journal = JSON.parse(await readFile(journalPath, "utf8"));
			journal.entries = journal.entries.filter(
				(entry: { tag: string }) => entry.tag !== PROBE_TAG,
			);
			journal.entries.push({
				idx: journal.entries.length,
				version: "7",
				when: probeCreatedAt,
				tag: PROBE_TAG,
				breakpoints: true,
			});
			await writeFile(journalPath, JSON.stringify(journal));
			await writeFile(
				join(migrations, `${PROBE_TAG}.sql`),
				`CREATE TABLE "${PROBE_TABLE}" ("id" integer);\n--> statement-breakpoint\n${secondStatement}`,
			);
			return migrations;
		}

		/** The first row of a query; both drivers return `{ rows }`. */
		async function firstRow(query: SQL): Promise<Record<string, unknown>> {
			const db = await getDb();
			const { rows } = (await db.execute(query)) as {
				rows: Record<string, unknown>[];
			};
			return rows[0] ?? {};
		}

		async function probeTableExists() {
			const row = await firstRow(
				sql`SELECT to_regclass(${`public.${PROBE_TABLE}`}) IS NOT NULL AS "exists"`,
			);
			return row.exists;
		}

		async function probeRecorded() {
			const row = await firstRow(
				sql`SELECT count(*)::int AS "count" FROM drizzle.__drizzle_migrations WHERE created_at = ${probeCreatedAt}`,
			);
			return row.count === 1;
		}

		/** Runs the probe with a second statement that fails, as it must. */
		async function migrateBrokenProbe() {
			const migrations = await writeProbe(
				`ALTER TABLE "no_such_table" ADD COLUMN "name" text;`,
			);
			await expect(migrateDb(migrations)).rejects.toThrow();
		}

		it("leaves no trace of a migration whose second statement fails", async () => {
			await migrateBrokenProbe();

			expect(await probeTableExists()).toBe(false);
			expect(await probeRecorded()).toBe(false);
		});

		it("applies the fixed migration cleanly on the next run", async () => {
			await migrateBrokenProbe();

			await migrateDb(
				await writeProbe(
					`ALTER TABLE "${PROBE_TABLE}" ADD COLUMN "name" text;`,
				),
			);

			expect(await probeTableExists()).toBe(true);
			expect(await probeRecorded()).toBe(true);
		});
	},
	60_000,
);

describe("getDb without DATABASE_URL", () => {
	let folder: string;

	beforeEach(async () => {
		folder = await mkdtemp(join(tmpdir(), "kanban-getdb-"));
		vi.stubEnv("DATABASE_URL", "");
		vi.stubEnv("PGLITE_DIR", join(folder, "pglite"));
	});

	afterEach(async () => {
		await closeDb();
		vi.unstubAllEnvs();
		await rm(folder, { recursive: true, force: true });
	});

	it.each(["production", "preview"])(
		"refuses to start on a Vercel %s deploy",
		(vercelEnv) => {
			vi.stubEnv("VERCEL", "1");
			vi.stubEnv("VERCEL_ENV", vercelEnv);

			expect(() => getDb()).toThrow(/DATABASE_URL is not set/);
		},
	);

	it("refuses to start on Vercel when VERCEL_ENV is missing", () => {
		vi.stubEnv("VERCEL", "1");
		vi.stubEnv("VERCEL_ENV", "");

		expect(() => getDb()).toThrow(/DATABASE_URL is not set/);
	});

	it("opens this worktree's PGlite under the Vercel dev runner", async () => {
		// `pnpm dev` runs server code in Nitro's Vercel dev runner, which sets
		// VERCEL=1 and VERCEL_ENV=development.
		vi.stubEnv("VERCEL", "1");
		vi.stubEnv("VERCEL_ENV", "development");

		const db = await getDb();
		const { rows } = (await db.execute(sql`SELECT 1 AS "one"`)) as {
			rows: Record<string, unknown>[];
		};

		expect(rows).toEqual([{ one: 1 }]);
		// A cold PGlite boot takes about 3s alone, but past the 5s default
		// while a full `pnpm test` loads every worker (#148).
	}, 60_000);
});

describe("openMemoryDb", () => {
	/** Adds a User with one Board, and returns the Board's place in the order. */
	async function addBoard(db: Db) {
		await db
			.insert(user)
			.values({ id: "ada", name: "Ada", email: "ada@example.test" });
		await createBoard(db, "ada", { name: "Garden" });
		return db.select({ createdSeq: board.createdSeq }).from(board);
	}

	it("is migrated, and empty again each time it is opened", async () => {
		const first = await addBoard(await openMemoryDb());

		const db = await openMemoryDb();

		expect(await listBoards(db, "ada")).toEqual([]);
		expect(await db.select().from(user)).toEqual([]);
		// The same User fits again, and its Board counts from the start.
		expect(await addBoard(db)).toEqual(first);
	}, 60_000);

	it("starts only one database for a whole test file", async () => {
		expect(await openMemoryDb()).toBe(await openMemoryDb());
	}, 60_000);
});
