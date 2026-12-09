import { describe, expect, test } from "vitest";

import { checkBranchName } from "./branch-name.ts";

describe("checkBranchName", () => {
	test.each([
		"feature/add-login-page",
		"fix/header-bug",
		"hotfix/security-patch",
		"chore/update-dependencies",
	])("%s is allowed", (name) => {
		expect(checkBranchName(name)).toEqual({ ok: true });
	});

	test.each([
		"dependabot/npm_and_yarn/vite-8.0.1",
		"claude/issue-73-20261209-0346",
	])("%s is exempt, since its name is not chosen by hand", (name) => {
		expect(checkBranchName(name)).toEqual({ ok: true });
	});

	test.each(["claude/", "dependabot"])(
		"%s is refused: an exempt prefix still needs a name after it",
		(name) => {
			expect(checkBranchName(name).ok).toBe(false);
		},
	);

	test.each([
		"feature/",
		"feature",
		"fix/Header-Bug",
		"chore/update_deps",
		"fix/header--bug",
		"feature/login/page",
	])("%s is refused for its description", (name) => {
		const result = checkBranchName(name);

		expect(result.ok).toBe(false);
		if (result.ok) return;
		expect(result.message).toContain("kebab-case");
	});

	test.each(["feat/x", "worktree-x", "release/v1.2.0", "x", "Feature/x"])(
		"%s is refused with the allowed prefixes",
		(name) => {
			const result = checkBranchName(name);

			expect(result.ok).toBe(false);
			if (result.ok) return;
			for (const prefix of ["feature/", "fix/", "hotfix/", "chore/"]) {
				expect(result.message).toContain(prefix);
			}
			expect(result.message).toContain(name);
		},
	);
});
