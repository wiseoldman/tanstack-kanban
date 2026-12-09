// @vitest-environment node
import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { drizzle } from "drizzle-orm/pglite";
import { expect, it } from "vitest";

import type { Db } from "../src/db.ts";
import { listBoards } from "../src/features/board/queries.ts";

// Runs the real `pnpm db:migrate` and `pnpm db:seed` scripts as their own
// processes, against a throwaway PGlite folder instead of this worktree's.
function run(script: string, pgliteDir: string): string {
	const env: NodeJS.ProcessEnv = { ...process.env, PGLITE_DIR: pgliteDir };
	delete env.DATABASE_URL;
	delete env.VERCEL;
	return execFileSync(process.execPath, [script], { env, encoding: "utf8" });
}

it("`pnpm db:seed` seeds a migrated PGlite folder, and a second run inserts nothing", async () => {
	const pgliteDir = mkdtempSync(join(tmpdir(), "kanban-seed-"));
	run("scripts/db-migrate.ts", pgliteDir);

	expect(run("scripts/db-seed.ts", pgliteDir)).toContain("3 Boards inserted");
	expect(run("scripts/db-seed.ts", pgliteDir)).toContain("0 Boards inserted");

	const db = drizzle({ connection: { dataDir: pgliteDir } });
	try {
		expect((await listBoards(db as unknown as Db)).map((b) => b.name)).toEqual([
			"Getting started",
			"Home renovation",
			"Product launch",
		]);
	} finally {
		await db.$client.close();
	}
}, 60_000);
