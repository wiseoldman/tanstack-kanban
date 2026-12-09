// `pnpm db:seed`: adds the known fake data (scripts/seed.ts) to the database
// this environment points at, like `pnpm db:migrate`: Neon when DATABASE_URL
// is set, otherwise this worktree's PGlite folder. Run it after migrating.
// It is idempotent. Locally, `pnpm dev` and `pnpm test:e2e` run it; on Neon
// only resetting test does (a manual run of deploy-test.yml).
import { closeDb, getDb } from "../src/db.ts";
import { seed } from "./seed.ts";

try {
	const inserted = await seed(await getDb());
	console.log(`Seed applied: ${inserted} Boards inserted`);
} finally {
	await closeDb();
}
