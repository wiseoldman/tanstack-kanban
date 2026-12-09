// `pnpm db:migrate`: applies the committed migrations in drizzle/ to the
// database this environment points at: Neon when DATABASE_URL is set,
// otherwise this worktree's PGlite folder (PGLITE_DIR, default .pglite/).
// Each deploy workflow runs it against its own Neon branch just before
// deploying (preview.yml, deploy-test.yml, release.yml), never at app start.
// Locally, `pnpm dev` and `pnpm test:e2e` run it first.
import { closeDb, migrateDb } from "../src/db.ts";

try {
	const target = await migrateDb();
	console.log(`Migrations applied to ${target}`);
} finally {
	await closeDb();
}
