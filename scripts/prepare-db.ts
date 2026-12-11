// The one way to prepare a database: migrate it, then seed it if asked, and
// always close it. `pnpm db:migrate` and `pnpm db:seed` are thin callers
// (scripts/db-migrate.ts, scripts/db-seed.ts); everything else runs those.
//
// Seeding a hosted database (DATABASE_URL set) needs an opt-in, and there are
// exactly two: `allowHostedSeed`, which only the test reset in
// deploy-test.yml passes, and `previewTester`, which only preview.yml passes
// and which seeds nothing but the preview tester's demo Boards. Production,
// which release.yml only migrates, is never seeded. Local PGlite needs no
// opt-in.
import { closeDb, type Db, getDb, migrateDb } from "../src/db.ts";
import { type PreviewTesterSeed, seed, seedPreviewTester } from "./seed.ts";

/** A database to prepare: where it is, and how to migrate, read and close it. */
export interface DbConnection {
	/** Whether it is a hosted (Neon) database rather than local PGlite. */
	hosted(): boolean;
	/** Applies the committed migrations and says, for logs, where it points. */
	migrate(): Promise<string>;
	getDb(): Promise<Db>;
	close(): Promise<void>;
}

/**
 * The database this environment points at, through the app's src/db.ts. It
 * is hosted exactly when src/db.ts opens Neon: DATABASE_URL is set.
 */
export const appDb: DbConnection = {
	hosted: () => Boolean(process.env.DATABASE_URL),
	migrate: () => migrateDb(),
	getDb,
	close: closeDb,
};

export interface PrepareOptions {
	/** Seed the known fake data after migrating. */
	seed?: boolean;
	/** Allow seeding a hosted database. Only the test reset passes it. */
	allowHostedSeed?: boolean;
	/**
	 * Instead of `seed`: give the preview tester with this email the demo
	 * Boards after migrating, making their User if needed. It is the preview
	 * deploy's opt-in, so it is allowed on a hosted database.
	 */
	previewTester?: string;
}

export interface PrepareReport {
	/** Where the database points, for logs: never includes credentials. */
	target: string;
	/** Seed Boards inserted; absent when seeding was not asked for. */
	seeded?: number;
	/** What the preview tester's seed did; absent when it was not asked for. */
	previewTester?: PreviewTesterSeed;
}

/**
 * Migrates the database, then seeds it when `seed` is set, and closes it
 * whether or not a step fails. Seeds the preview tester instead when
 * `previewTester` is set. A hosted `seed` without `allowHostedSeed` is
 * refused before any step runs.
 */
export async function prepareDb(
	options: PrepareOptions = {},
	connection: DbConnection = appDb,
): Promise<PrepareReport> {
	try {
		if (options.seed && options.previewTester !== undefined) {
			throw new Error(
				"Seed the known fake data or the preview tester, not both.",
			);
		}
		if (options.seed && connection.hosted() && !options.allowHostedSeed) {
			throw new Error(
				"Refusing to seed a hosted database (DATABASE_URL is set). Only the test reset may, with `pnpm db:seed --allow-hosted`, and a preview, with `pnpm db:seed --preview-tester <email>`.",
			);
		}
		const target = await connection.migrate();
		if (options.previewTester !== undefined) {
			const db = await connection.getDb();
			return {
				target,
				previewTester: await seedPreviewTester(db, options.previewTester),
			};
		}
		if (!options.seed) return { target };
		return { target, seeded: await seed(await connection.getDb()) };
	} finally {
		await connection.close();
	}
}
