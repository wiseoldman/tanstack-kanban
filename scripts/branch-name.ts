/**
 * Branch naming rule (ADR 0002). CI runs this on every PR's head branch,
 * and the claim skill runs it before renaming a worktree branch.
 *
 * Usage: node scripts/branch-name.ts <branch>
 * Exits 0 if the name is allowed, 1 with the rule if not.
 *
 * CI runs it before `pnpm install`, so it imports only Node built-ins.
 */
import { pathToFileURL } from "node:url";

export type BranchNameCheck = { ok: true } | { ok: false; message: string };

/** The kinds of work a branch can hold. No `release/`: releases are tags. */
const PREFIXES = ["feature", "fix", "hotfix", "chore"];

/** Prefixes of branches whose names a bot picks, so they can't follow the rule. */
const EXEMPT = ["dependabot", "claude"];

const KEBAB_CASE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export function checkBranchName(name: string): BranchNameCheck {
	const slash = name.indexOf("/");
	const prefix = slash === -1 ? name : name.slice(0, slash);
	const description = slash === -1 ? "" : name.slice(slash + 1);

	if (EXEMPT.includes(prefix) && description) return { ok: true };
	if (PREFIXES.includes(prefix) && KEBAB_CASE.test(description)) {
		return { ok: true };
	}

	const allowed = PREFIXES.map((p) => `${p}/`).join(", ");
	const exempt = EXEMPT.map((p) => `${p}/`).join(" and ");
	return {
		ok: false,
		message: `Branch "${name}" must be <prefix>/<kebab-case-description>, where <prefix> is one of ${allowed} (for example fix/header-bug). ${exempt} branches are exempt. See docs/adr/0002-trunk-based-human-merges.md.`,
	};
}

function main(argv: string[]): number {
	const name = argv[0];
	if (!name) {
		console.error("Usage: node scripts/branch-name.ts <branch>");
		return 2;
	}
	const result = checkBranchName(name);
	if (!result.ok) {
		console.error(result.message);
		return 1;
	}
	console.log(`OK: ${name}`);
	return 0;
}

if (
	process.argv[1] &&
	import.meta.url === pathToFileURL(process.argv[1]).href
) {
	process.exitCode = main(process.argv.slice(2));
}
