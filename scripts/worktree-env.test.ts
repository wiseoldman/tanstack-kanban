// @vitest-environment node
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, test, vi } from "vitest";

import {
	loadPgliteDirs,
	loadWorktreeEnv,
	worktreeEnv,
} from "./worktree-env.ts";

const created: string[] = [];

afterEach(() => {
	vi.unstubAllEnvs();
	for (const dir of created.splice(0)) {
		rmSync(dir, { recursive: true, force: true });
	}
});

function mainCheckout(): string {
	const root = mkdtempSync(join(tmpdir(), "kanban-main-"));
	created.push(root);
	mkdirSync(join(root, ".git"));
	return root;
}

/** Fixed paths, so the ports derived from them are the same on every run. */
function linkedWorktree(name: string): string {
	const parent = join(tmpdir(), "kanban-worktrees");
	created.push(parent);
	const root = join(parent, name);
	mkdirSync(root, { recursive: true });
	writeFileSync(join(root, ".git"), "gitdir: /repo/.git/worktrees/x\n");
	return root;
}

describe("loadWorktreeEnv", () => {
	test("the main checkout uses the default ports and its own database folder", () => {
		const root = mainCheckout();

		expect(loadWorktreeEnv(root, {})).toEqual({
			port: 3000,
			e2ePort: 4173,
			pgliteDir: join(root, ".pglite"),
		});
	});

	test("linked worktrees get their own stable ports, away from the main checkout", () => {
		const a = linkedWorktree("issue-5-worktrees");
		const b = linkedWorktree("issue-9-columns");

		const envA = loadWorktreeEnv(a, {});
		const envB = loadWorktreeEnv(b, {});

		expect(envA.port).not.toBe(3000);
		expect(envA.e2ePort).not.toBe(4173);
		expect(envA.port).not.toBe(envB.port);
		expect(envA.e2ePort).not.toBe(envB.e2ePort);
		expect(loadWorktreeEnv(a, {})).toEqual(envA);
		expect(envA.pgliteDir).toBe(join(a, ".pglite"));
	});

	test(".env.local overrides the defaults, with relative paths kept inside the worktree", () => {
		const root = mainCheckout();
		writeFileSync(
			join(root, ".env.local"),
			"PORT=3100\nE2E_PORT=4300\nPGLITE_DIR=data/db\nOTHER=x\n",
		);

		expect(loadWorktreeEnv(root, {})).toEqual({
			port: 3100,
			e2ePort: 4300,
			pgliteDir: join(root, "data", "db"),
		});
	});

	test("variables set in the shell win over .env.local", () => {
		const root = mainCheckout();
		writeFileSync(join(root, ".env.local"), "PORT=3100\nE2E_PORT=4300\n");

		const dbDir = join(tmpdir(), "kanban-db");
		const env = loadWorktreeEnv(root, { PORT: "3200", PGLITE_DIR: dbDir });

		expect(env).toEqual({ port: 3200, e2ePort: 4300, pgliteDir: dbDir });
	});

	test("a port that is not a number is rejected with the variable's name", () => {
		const root = mainCheckout();

		expect(() => loadWorktreeEnv(root, { E2E_PORT: "abc" })).toThrow(
			/E2E_PORT/,
		);
	});
});

describe("loadPgliteDirs", () => {
	test("dev, e2e and verify each get their own folder inside the worktree", () => {
		const root = mainCheckout();

		expect(loadPgliteDirs(root, {})).toEqual({
			dev: join(root, ".pglite"),
			e2e: join(root, ".pglite-e2e"),
			verify: join(root, ".pglite-verify"),
		});
	});

	test("dev's folder is the one the app opens by default", () => {
		const root = mainCheckout();
		writeFileSync(join(root, ".env.local"), "PGLITE_DIR=data/db\n");

		expect(loadPgliteDirs(root, {}).dev).toBe(
			loadWorktreeEnv(root, {}).pgliteDir,
		);
	});

	test("a PGLITE_DIR in .env.local names dev's folder only", () => {
		const root = mainCheckout();
		writeFileSync(join(root, ".env.local"), "PGLITE_DIR=data/db\n");

		expect(loadPgliteDirs(root, {})).toEqual({
			dev: join(root, "data", "db"),
			e2e: join(root, ".pglite-e2e"),
			verify: join(root, ".pglite-verify"),
		});
	});

	test("a PGLITE_DIR set in the shell wins for every purpose", () => {
		const root = mainCheckout();
		writeFileSync(join(root, ".env.local"), "PGLITE_DIR=data/db\n");

		expect(loadPgliteDirs(root, { PGLITE_DIR: "shared" })).toEqual({
			dev: join(root, "shared"),
			e2e: join(root, "shared"),
			verify: join(root, "shared"),
		});
	});
});

describe("worktreeEnv", () => {
	// This test file sits next to worktree-env.ts, so both find the same root.
	const repoRoot = fileURLToPath(new URL("..", import.meta.url));

	test("resolves from the repository root its own file sits in", () => {
		vi.stubEnv("PGLITE_DIR", "from-shell");
		vi.stubEnv("PORT", "3456");
		vi.stubEnv("E2E_PORT", "4567");

		expect(worktreeEnv()).toEqual({
			port: 3456,
			e2ePort: 4567,
			pgliteDir: resolve(repoRoot, "from-shell"),
			pgliteDirs: {
				dev: resolve(repoRoot, "from-shell"),
				e2e: resolve(repoRoot, "from-shell"),
				verify: resolve(repoRoot, "from-shell"),
			},
		});
	});

	test("names the e2e and verify folders inside that root", () => {
		vi.stubEnv("PGLITE_DIR", "");

		const { pgliteDirs } = worktreeEnv();

		expect(pgliteDirs.e2e).toBe(join(repoRoot, ".pglite-e2e"));
		expect(pgliteDirs.verify).toBe(join(repoRoot, ".pglite-verify"));
	});
});
