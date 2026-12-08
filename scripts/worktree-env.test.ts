import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, test } from "vitest";

import { loadWorktreeEnv } from "./worktree-env.ts";

function mainCheckout(): string {
	const root = mkdtempSync(join(tmpdir(), "kanban-main-"));
	mkdirSync(join(root, ".git"));
	return root;
}

function linkedWorktree(name: string): string {
	const root = join(tmpdir(), "kanban-worktrees", name);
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

		const env = loadWorktreeEnv(root, { PORT: "3200", PGLITE_DIR: "/tmp/db" });

		// An absolute path stays put: `resolve` gives its platform form
		// (`C:\tmp\db` on Windows).
		expect(env).toEqual({
			port: 3200,
			e2ePort: 4300,
			pgliteDir: resolve("/tmp/db"),
		});
	});

	test("a port that is not a number is rejected with the variable's name", () => {
		const root = mainCheckout();

		expect(() => loadWorktreeEnv(root, { E2E_PORT: "abc" })).toThrow(
			/E2E_PORT/,
		);
	});
});
