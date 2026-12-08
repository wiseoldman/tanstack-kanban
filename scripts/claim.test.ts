import { describe, expect, test } from "vitest";

import {
	type ClaimContext,
	checkClaim,
	findOverlaps,
	type IssueSnapshot,
	parseScope,
} from "./claim.ts";

function issue(overrides: Partial<IssueSnapshot> = {}): IssueSnapshot {
	return {
		number: 21,
		title: "/claim takes an issue safely",
		state: "open",
		labels: ["ready-for-agent"],
		assignees: [],
		openBlockers: 0,
		body: "## Scope\n\n`scripts/claim.ts` and `.claude/skills/claim/`. Not `.github/`.",
		...overrides,
	};
}

function context(overrides: Partial<ClaimContext> = {}): ClaimContext {
	return {
		issue: issue(),
		inProgress: [],
		openPulls: [],
		force: false,
		...overrides,
	};
}

describe("parseScope", () => {
	test("reads the backticked paths of the Scope section and skips the Not sentence", () => {
		const body = [
			"## What to build",
			"Touches `src/other.ts` in passing.",
			"",
			"## Scope",
			"",
			"`vite.config.ts`, the docs in `docs/adr/` and specs matching `e2e/**/*.spec.ts`. Not `.github/`, not `playwright.config.ts`.",
			"",
			"## Acceptance criteria",
			"- [ ] `README.md` mentions it",
		].join("\n");

		expect(parseScope(body)).toEqual([
			"vite.config.ts",
			"docs/adr/",
			"e2e/**/*.spec.ts",
		]);
	});

	test("an issue without a Scope section has no scope", () => {
		expect(
			parseScope("## What to build\n\nEdits `src/router.tsx`."),
		).toBeNull();
	});
});

describe("findOverlaps", () => {
	test("the same file in both scopes overlaps", () => {
		expect(
			findOverlaps(
				["CLAUDE.md", "scripts/claim.ts"],
				["docs/x.md", "CLAUDE.md"],
			),
		).toEqual([{ mine: "CLAUDE.md", theirs: "CLAUDE.md" }]);
	});

	test("a file inside a claimed folder overlaps, whichever side claims the folder", () => {
		expect(
			findOverlaps(["src/features/board/"], ["src/features/board/Board.tsx"]),
		).toEqual([
			{ mine: "src/features/board/", theirs: "src/features/board/Board.tsx" },
		]);
		expect(findOverlaps(["docs/adr/0004-x.md"], ["docs/"])).toEqual([
			{ mine: "docs/adr/0004-x.md", theirs: "docs/" },
		]);
	});

	test("a folder doesn't overlap a sibling whose name starts the same", () => {
		expect(
			findOverlaps(["src/features/board/"], ["src/features/boards.ts"]),
		).toEqual([]);
	});

	test("a folder named without its trailing slash still contains its files", () => {
		expect(findOverlaps([".github"], [".github/workflows/ci.yml"])).toEqual([
			{ mine: ".github", theirs: ".github/workflows/ci.yml" },
		]);
	});

	test("a glob overlaps the paths it matches and not the ones it doesn't", () => {
		expect(
			findOverlaps(
				["e2e/**/*.spec.ts"],
				["e2e/auth/login.spec.ts", "e2e/fixtures.ts"],
			),
		).toEqual([{ mine: "e2e/**/*.spec.ts", theirs: "e2e/auth/login.spec.ts" }]);
		expect(findOverlaps(["src/*.tsx"], ["src/features/x.tsx"])).toEqual([]);
	});

	test("a glob overlaps a folder that could hold its matches", () => {
		expect(findOverlaps(["src/**/*.test.ts"], ["src/features/"])).toEqual([
			{ mine: "src/**/*.test.ts", theirs: "src/features/" },
		]);
		expect(findOverlaps(["src/**/*.test.ts"], ["scripts/"])).toEqual([]);
	});

	test("a glob overlaps a folder named without its trailing slash", () => {
		expect(findOverlaps([".github/**/*.yml"], [".github"])).toEqual([
			{ mine: ".github/**/*.yml", theirs: ".github" },
		]);
		expect(findOverlaps(["src/*.tsx"], ["src/features/x.tsx"])).toEqual([]);
	});

	test("unrelated scopes don't overlap", () => {
		expect(
			findOverlaps(
				[".claude/skills/claim/", "scripts/claim.ts", "CLAUDE.md"],
				[".github/workflows/", "src/routes/index.tsx", "e2e/**/*.spec.ts"],
			),
		).toEqual([]);
	});
});

describe("checkClaim", () => {
	test("a clean, unblocked ready-for-agent issue can be claimed, with its Scope", () => {
		expect(checkClaim(context())).toEqual({
			claim: true,
			scope: ["scripts/claim.ts", ".claude/skills/claim/"],
			forcedConflicts: [],
		});
	});

	test.each([
		["it isn't ready", { labels: ["needs-triage"] }, "not `ready-for-agent`"],
		[
			"it is already in progress",
			{ labels: ["ready-for-agent", "in-progress"] },
			"already `in-progress`",
		],
		[
			"it is already assigned",
			{ assignees: ["someone"] },
			"already assigned to @someone",
		],
		["it has open blockers", { openBlockers: 2 }, "2 open blockers"],
		["it is closed", { state: "closed" as const }, "is closed"],
		[
			"it has no Scope section",
			{ body: "## What to build\n\nStuff." },
			"add a Scope section first",
		],
		[
			"its Scope names no paths",
			{ body: "## Scope\n\nA new workflow file." },
			"names no paths",
		],
	])("refuses when %s", (_, overrides, reason) => {
		const verdict = checkClaim(context({ issue: issue(overrides) }));

		expect(verdict.claim).toBe(false);
		expect(verdict.claim === false && verdict.reasons.join("\n")).toContain(
			reason,
		);
	});

	test("refuses a second touches-schema issue, naming the one in progress", () => {
		const verdict = checkClaim(
			context({
				issue: issue({ labels: ["ready-for-agent", "touches-schema"] }),
				inProgress: [
					issue({
						number: 23,
						labels: ["in-progress", "touches-schema"],
						body: "## Scope\n\n`src/db/`.",
					}),
				],
			}),
		);

		expect(verdict).toMatchObject({
			claim: false,
			reasons: [expect.stringContaining("#23")],
		});
	});

	test.each([
		["missing label", { issue: issue({ labels: ["needs-triage"] }) }],
		["open blocker", { issue: issue({ openBlockers: 1 }) }],
		[
			"second touches-schema",
			{
				issue: issue({ labels: ["ready-for-agent", "touches-schema"] }),
				inProgress: [
					issue({ number: 23, labels: ["in-progress", "touches-schema"] }),
				],
			},
		],
	])("--force doesn't override a %s", (_, overrides) => {
		expect(checkClaim(context({ ...overrides, force: true })).claim).toBe(
			false,
		);
	});

	const verify = issue({
		number: 22,
		title: "/verify",
		labels: ["ready-for-agent", "in-progress"],
		body: "## Scope\n\n`.claude/skills/verify/` and `CLAUDE.md`.",
	});
	const claimSkill = issue({
		body: "## Scope\n\n`.claude/skills/claim/`, `scripts/claim.ts` and `CLAUDE.md`.",
	});

	test("refuses on a Scope overlap with an in-progress issue, naming it and the shared paths", () => {
		expect(
			checkClaim(context({ issue: claimSkill, inProgress: [verify] })),
		).toEqual({
			claim: false,
			reasons: [
				"Scope overlaps #22 (/verify), which is `in-progress`: CLAUDE.md.",
			],
			conflicts: [
				{
					kind: "issue",
					number: 22,
					title: "/verify",
					overlaps: [{ mine: "CLAUDE.md", theirs: "CLAUDE.md" }],
				},
			],
		});
	});

	test("refuses when an open PR changes files inside the Scope", () => {
		const verdict = checkClaim(
			context({
				issue: claimSkill,
				openPulls: [
					{
						number: 40,
						title: "Tidy skills",
						files: [".claude/skills/claim/SKILL.md", "README.md"],
					},
				],
			}),
		);

		expect(verdict).toMatchObject({
			claim: false,
			reasons: [
				"Scope overlaps PR #40 (Tidy skills), which is open: .claude/skills/claim/ ↔ .claude/skills/claim/SKILL.md.",
			],
		});
	});

	test("an in-progress issue without a Scope section can't conflict", () => {
		const unscoped = issue({
			number: 30,
			labels: ["in-progress"],
			body: "No scope here.",
		});

		expect(
			checkClaim(context({ issue: claimSkill, inProgress: [unscoped] })).claim,
		).toBe(true);
	});

	test("--force claims despite the overlap and reports what it overrode", () => {
		expect(
			checkClaim(
				context({ issue: claimSkill, inProgress: [verify], force: true }),
			),
		).toEqual({
			claim: true,
			scope: [".claude/skills/claim/", "scripts/claim.ts", "CLAUDE.md"],
			forcedConflicts: [
				{
					kind: "issue",
					number: 22,
					title: "/verify",
					overlaps: [{ mine: "CLAUDE.md", theirs: "CLAUDE.md" }],
				},
			],
		});
	});
});
