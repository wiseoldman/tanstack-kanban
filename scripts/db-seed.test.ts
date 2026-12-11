// @vitest-environment node
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";

// What `pnpm db:seed` does is tested in-process in prepare-db.test.ts. These
// only check the command-line wiring: the real script, as its own process,
// against a throwaway PGlite folder instead of this worktree's.
function childEnv(extra: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
	const env: NodeJS.ProcessEnv = { ...process.env, ...extra };
	if (!extra.DATABASE_URL) delete env.DATABASE_URL;
	delete env.VERCEL;
	return env;
}

it("`pnpm db:seed` migrates and seeds a fresh PGlite folder", () => {
	const pgliteDir = mkdtempSync(join(tmpdir(), "kanban-seed-"));

	const out = execFileSync(process.execPath, ["scripts/db-seed.ts"], {
		env: childEnv({ PGLITE_DIR: pgliteDir }),
		encoding: "utf8",
	});

	expect(out).toContain("Migrations applied to PGlite");
	expect(out).toContain("2 Boards inserted");
}, 60_000);

it("`pnpm db:seed` refuses a hosted database without --allow-hosted", () => {
	const run = spawnSync(process.execPath, ["scripts/db-seed.ts"], {
		// Never reached: the refusal comes before any connection.
		env: childEnv({
			DATABASE_URL: "postgresql://u:p@unreachable.invalid/kanban",
		}),
		encoding: "utf8",
	});

	expect(run.status).not.toBe(0);
	expect(run.stderr).toContain("Refusing to seed a hosted database");
}, 60_000);

it("`pnpm db:seed --preview-tester` gives the tester in PREVIEW_TESTER_EMAIL the demo Boards, once", () => {
	const pgliteDir = mkdtempSync(join(tmpdir(), "kanban-seed-"));
	const run = () =>
		execFileSync(process.execPath, ["scripts/db-seed.ts", "--preview-tester"], {
			env: childEnv({
				PGLITE_DIR: pgliteDir,
				PREVIEW_TESTER_EMAIL: "tester@example.test",
			}),
			encoding: "utf8",
		});

	const first = run();
	expect(first).toContain("Migrations applied to PGlite");
	expect(first).toContain(
		"Preview tester seeded: User created, 2 demo Boards given",
	);
	expect(first).not.toContain("tester@example.test");

	expect(run()).toContain(
		"Preview tester seeded: User already there, 0 demo Boards given",
	);
}, 60_000);

it("`pnpm db:seed --preview-tester` without PREVIEW_TESTER_EMAIL migrates and says it skipped seeding", () => {
	const pgliteDir = mkdtempSync(join(tmpdir(), "kanban-seed-"));

	const out = execFileSync(
		process.execPath,
		["scripts/db-seed.ts", "--preview-tester"],
		{
			env: childEnv({ PGLITE_DIR: pgliteDir, PREVIEW_TESTER_EMAIL: "" }),
			encoding: "utf8",
		},
	);

	expect(out).toContain("Migrations applied to PGlite");
	expect(out).toContain("PREVIEW_TESTER_EMAIL is not set: skipped seeding");
}, 60_000);
