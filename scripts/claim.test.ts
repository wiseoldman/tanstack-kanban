import { describe, expect, test } from "vitest";

import {
	type ClaimContext,
	checkClaim,
	findOverlaps,
	type IssueSnapshot,
	parseScope,
	runClaim,
} from "./claim.ts";
import { FakeGitHub, type ListedIssue } from "./claim-github.ts";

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
		unattended: false,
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
		[
			"GitHub didn't say how many open blockers it has",
			{ openBlockers: null },
			"GitHub did not return #21's open-blocker count, so claim can't tell whether it is blocked.",
		],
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

function listed(overrides: Partial<ListedIssue> = {}): ListedIssue {
	return { ...issue(overrides), isPullRequest: false, ...overrides };
}

/** Runs claim against `github`, capturing what it prints and its exit code. */
function run(github: FakeGitHub, ...argv: string[]) {
	const stdout: string[] = [];
	const stderr: string[] = [];
	const code = runClaim(argv, github, {
		log: (line) => stdout.push(line),
		error: (line) => stderr.push(line),
	});
	return { code, stdout: stdout.join("\n"), stderr: stderr.join("\n") };
}

describe("runClaim", () => {
	test("claims a claimable issue: assigns the user, then labels it in-progress", () => {
		const github = new FakeGitHub({ issues: [listed()], login: "agent" });

		expect(run(github, "#21")).toEqual({
			code: 0,
			stdout: [
				"CLAIMED: #21 /claim takes an issue safely, assigned to @agent, labelled `in-progress`.",
				"Scope:",
				"- scripts/claim.ts",
				"- .claude/skills/claim/",
			].join("\n"),
			stderr: "",
		});
		expect(github.writes).toEqual([
			{ kind: "assign", issue: 21, login: "agent" },
			{ kind: "label", issue: 21, label: "in-progress" },
		]);
	});

	const overlapping = listed({
		number: 22,
		title: "/verify",
		labels: ["ready-for-agent", "in-progress"],
		body: "## Scope\n\n`scripts/claim.ts`.",
	});

	test("refuses an overlapping issue with exit 1, writing nothing", () => {
		const github = new FakeGitHub({ issues: [listed(), overlapping] });

		expect(run(github, "21")).toEqual({
			code: 1,
			stdout: [
				"REFUSED: #21 /claim takes an issue safely was not claimed.",
				"- Scope overlaps #22 (/verify), which is `in-progress`: scripts/claim.ts.",
				"Pick another ticket from the frontier (claimable issues with no overlap).",
			].join("\n"),
			stderr: "",
		});
		expect(github.writes).toEqual([]);
	});

	test("--check reports a claimable issue without claiming it", () => {
		const github = new FakeGitHub({ issues: [listed()] });

		expect(run(github, "21", "--check")).toEqual({
			code: 0,
			stdout: [
				"CLAIMABLE: #21 /claim takes an issue safely",
				"Scope:",
				"- scripts/claim.ts",
				"- .claude/skills/claim/",
			].join("\n"),
			stderr: "",
		});
		expect(github.writes).toEqual([]);
	});

	test("--check --force names the overlap it would override, without claiming", () => {
		const github = new FakeGitHub({ issues: [listed(), overlapping] });

		const { code, stdout } = run(github, "21", "--check", "--force");

		expect(code).toBe(0);
		expect(stdout).toContain(
			"--force would override: Scope overlaps #22 (/verify), which is `in-progress`: scripts/claim.ts.",
		);
		expect(github.writes).toEqual([]);
	});

	test("--force claims, then comments on the claimed issue and the overlapping one", () => {
		const github = new FakeGitHub({
			issues: [listed(), overlapping],
			login: "owner",
		});
		const comment = [
			"#21 was claimed with `/claim --force` although its Scope overlaps #22.",
			"",
			"Shared: scripts/claim.ts",
			"",
			"The owner chose to override the overlap; coordinate changes to these paths.",
		].join("\n");

		const { code, stdout } = run(github, "21", "--force");

		expect(code).toBe(0);
		expect(stdout.split("\n").slice(0, 2)).toEqual([
			"FORCED past: Scope overlaps #22 (/verify), which is `in-progress`: scripts/claim.ts.",
			"CLAIMED: #21 /claim takes an issue safely, assigned to @owner, labelled `in-progress`.",
		]);
		expect(github.writes).toEqual([
			{ kind: "assign", issue: 21, login: "owner" },
			{ kind: "label", issue: 21, label: "in-progress" },
			{ kind: "comment", issue: 21, body: comment },
			{ kind: "comment", issue: 22, body: comment },
		]);
	});

	test.each([[[]], [["--check"]], [["abc"]], [["0"]], [["#-3"]]])(
		"exits 2 with the usage on bad arguments %j, before touching GitHub",
		(argv) => {
			const github = new FakeGitHub({ issues: [] });

			expect(run(github, ...argv)).toEqual({
				code: 2,
				stdout: "",
				stderr:
					"Usage: node scripts/claim.ts <issue> [--check] [--force] [--unattended]",
			});
		},
	);

	test("exits 2 when GitHub fails, writing nothing", () => {
		const github = new FakeGitHub({ issues: [] });

		expect(run(github, "21")).toEqual({
			code: 2,
			stdout: "",
			stderr: "claim failed: gh: Not Found (HTTP 404) for issue 21",
		});
		expect(github.writes).toEqual([]);
	});

	test("--unattended refuses a ready-for-human issue that a plain claim takes", () => {
		const github = new FakeGitHub({
			issues: [listed({ labels: ["ready-for-human"] })],
		});

		expect(run(github, "21", "--check").code).toBe(0);
		expect(run(github, "21", "--check", "--unattended")).toEqual({
			code: 1,
			stdout: [
				"REFUSED: #21 /claim takes an issue safely was not claimed.",
				"- #21 is not `ready-for-agent`, which an unattended claim needs.",
			].join("\n"),
			stderr: "",
		});
	});

	test("--unattended still claims a ready-for-agent issue", () => {
		const github = new FakeGitHub({ issues: [listed()] });

		expect(run(github, "21", "--check", "--unattended").code).toBe(0);
	});

	test("when labelling fails after the assign, undoes the assign and exits 2", () => {
		const github = new FakeGitHub({
			issues: [listed()],
			login: "agent",
			failing: ["label"],
		});

		expect(run(github, "21")).toEqual({
			code: 2,
			stdout: "",
			stderr: [
				"claim failed: gh: label failed on issue 21",
				"Undid the claim: unassigned @agent from #21, which is as it was before.",
			].join("\n"),
		});
		expect(github.issue(21).assignees).toEqual([]);
		expect(github.issue(21).labels).toEqual(["ready-for-agent"]);
	});

	test("says so when the undo fails too, so the half-claim can be fixed by hand", () => {
		const github = new FakeGitHub({
			issues: [listed()],
			login: "agent",
			failing: ["label", "unassign"],
		});

		const { code, stderr } = run(github, "21");

		expect(code).toBe(2);
		expect(stderr).toContain(
			"Could not undo the claim: #21 is still assigned to @agent without `in-progress`; unassign @agent by hand (gh: unassign failed on issue 21).",
		);
		expect(github.issue(21).assignees).toEqual(["agent"]);
	});

	test("an in-progress PR and the issue itself never count as overlaps", () => {
		const github = new FakeGitHub({
			issues: [
				listed({ labels: ["ready-for-agent", "in-progress"] }),
				{ ...overlapping, number: 50, isPullRequest: true },
			],
		});

		const { code, stdout } = run(github, "21", "--check");

		expect(code).toBe(1);
		expect(stdout).toContain("already `in-progress`");
		expect(stdout).not.toContain("Scope overlaps");
	});

	test("reads every page: overlaps on page 2 of issues, pulls and a pull's files", () => {
		const elsewhere = (number: number) =>
			listed({
				number,
				labels: ["in-progress"],
				body: "## Scope\n\n`docs/elsewhere.md`.",
			});
		const pulls = Array.from({ length: 101 }, (_, i) => ({
			number: 1000 + i,
			title: `PR ${1000 + i}`,
			files: ["README.md"],
		}));
		pulls[100].files = [
			...Array.from({ length: 100 }, (_, i) => `src/file-${i}.ts`),
			".claude/skills/claim/SKILL.md",
		];
		const github = new FakeGitHub({
			issues: [
				listed(),
				...Array.from({ length: 100 }, (_, i) => elsewhere(100 + i)),
				{ ...overlapping, number: 300 },
			],
			pulls,
		});

		const { code, stdout } = run(github, "21", "--check");

		expect(code).toBe(1);
		expect(stdout).toContain("Scope overlaps #300 (/verify)");
		expect(stdout).toContain(
			"Scope overlaps PR #1100 (PR 1100), which is open: .claude/skills/claim/ ↔ .claude/skills/claim/SKILL.md.",
		);
	});
});
