// `pnpm db:migrate`: applies the committed migrations in drizzle/ to the
// database this environment points at: Neon when DATABASE_URL is set,
// otherwise this worktree's PGlite folder (PGLITE_DIR, default .pglite/).
// Each deploy workflow runs it against its own Neon branch just before
// deploying (preview.yml, deploy-test.yml, release.yml), never at app start.
// It never seeds. The steps live in scripts/prepare-db.ts.
import { prepareDb } from "./prepare-db.ts";

const { target } = await prepareDb({ env: process.env });
console.log(`Migrations applied to ${target}`);
