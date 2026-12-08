/**
 * `/claim <issue>`: the safe way to take a ticket.
 *
 *   node scripts/claim.ts <issue> [--check] [--force]
 *
 * Refuses (claims nothing, exit 1) when the issue isn't claimable or its Scope
 * overlaps an `in-progress` issue or an open PR's changed files. Otherwise it
 * assigns the current `gh` user and adds `in-progress` (exit 0). `--check`
 * only reports. `--force` is the owner's override for Scope overlaps only, and
 * comments on both sides; agents never pass it unless the human asks.
 */
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const CLAIMABLE_LABELS = ["ready-for-agent", "ready-for-human"];
const BACKTICKED = /`([^`\n]+)`/g;
const EXCLUSION = /^\s*(?:[-*]\s+)?(?:not|no)\b/i;

/**
 * The paths and globs an issue's `## Scope` section claims, or `null` when the
 * body has no Scope section.
 *
 * A claimed path is any backticked token that looks like a path (it contains
 * `/`, `.` or a glob character). Sentences and list items that start with
 * "Not" or "No" list what is out of scope, so their paths are skipped.
 */
export function parseScope(body: string): string[] | null {
	const section = scopeSection(body);
	if (section === null) return null;

	const tokens: string[] = [];
	const masked = section.replace(BACKTICKED, (_, token: string) => {
		tokens.push(token.trim());
		return `⟦${tokens.length - 1}⟧`;
	});

	const paths: string[] = [];
	for (const sentence of masked.split(/(?<=[.!?;])\s+|\n+/)) {
		if (EXCLUSION.test(sentence)) continue;
		for (const [, index] of sentence.matchAll(/⟦(\d+)⟧/g)) {
			const path = normalisePath(tokens[Number(index)]);
			if (looksLikePath(path) && !paths.includes(path)) paths.push(path);
		}
	}
	return paths;
}

function scopeSection(body: string): string | null {
	const lines = body.replace(/\r\n/g, "\n").split("\n");
	const start = lines.findIndex((line) => /^##\s+scope\s*$/i.test(line));
	if (start === -1) return null;
	const end = lines.findIndex((line, i) => i > start && /^#{1,2}\s/.test(line));
	return lines.slice(start + 1, end === -1 ? undefined : end).join("\n");
}

function normalisePath(path: string): string {
	return path.replace(/^\.\//, "");
}

function looksLikePath(token: string): boolean {
	return !/\s/.test(token) && /[/.*?{]/.test(token);
}

export interface Overlap {
	/** The path or glob from the scope being claimed. */
	mine: string;
	/** The path or glob from the other issue's scope or PR's changed files. */
	theirs: string;
}

/** Every pair of paths or globs from the two scopes that can name the same file. */
export function findOverlaps(mine: string[], theirs: string[]): Overlap[] {
	const overlaps: Overlap[] = [];
	for (const a of mine) {
		for (const b of theirs) {
			if (pathsOverlap(a, b)) overlaps.push({ mine: a, theirs: b });
		}
	}
	return overlaps;
}

function pathsOverlap(a: string, b: string): boolean {
	if (isGlob(a) && isGlob(b)) return foldersMeet(globBase(a), globBase(b));
	if (isGlob(a)) return globTouches(a, b);
	if (isGlob(b)) return globTouches(b, a);
	return a === b || isInside(a, b) || isInside(b, a);
}

const GLOB_CHARS = /[*?{]/;

function isGlob(path: string): boolean {
	return GLOB_CHARS.test(path);
}

/** Whether `glob` matches `path`, or `path` is a folder (with or without `/`) that could hold a match. */
function globTouches(glob: string, path: string): boolean {
	if (globToRegExp(glob).test(path)) return true;
	if (path.endsWith("/")) return foldersMeet(globBase(glob), path);
	return globBase(glob).startsWith(`${path}/`);
}

/** The folder part of a glob before its first wildcard: `src/` for `src/**`. */
function globBase(glob: string): string {
	const literal = glob.slice(0, glob.search(GLOB_CHARS));
	return literal.slice(0, literal.lastIndexOf("/") + 1);
}

/** Whether one folder (each ending in `/`, or empty for the repo root) contains the other. */
function foldersMeet(a: string, b: string): boolean {
	return a.startsWith(b) || b.startsWith(a);
}

function globToRegExp(glob: string): RegExp {
	let source = "";
	for (let i = 0; i < glob.length; i++) {
		const char = glob[i];
		if (glob.startsWith("**/", i)) {
			source += "(?:.*/)?";
			i += 2;
		} else if (glob.startsWith("**", i)) {
			source += ".*";
			i += 1;
		} else if (char === "*") source += "[^/]*";
		else if (char === "?") source += "[^/]";
		else if (char === "{") source += "(?:";
		else if (char === "}") source += ")";
		else if (char === ",") source += "|";
		else source += char.replace(/[.+^$()|[\]\\]/g, "\\$&");
	}
	return new RegExp(`^${source}$`);
}

/** Whether `path` lies inside `folder`, written with or without a trailing `/`. */
function isInside(path: string, folder: string): boolean {
	return path.startsWith(folder.endsWith("/") ? folder : `${folder}/`);
}

/** What `/claim` needs to know about an issue. */
export interface IssueSnapshot {
	number: number;
	title: string;
	state: "open" | "closed";
	labels: string[];
	assignees: string[];
	/** Open native blockers (`issue_dependencies_summary.blocked_by`). */
	openBlockers: number;
	body: string;
}

/** An open pull request and the files it changes. */
export interface PullSnapshot {
	number: number;
	title: string;
	files: string[];
}

export interface ClaimContext {
	/** The issue to claim. */
	issue: IssueSnapshot;
	/** Every other open `in-progress` issue. */
	inProgress: IssueSnapshot[];
	openPulls: PullSnapshot[];
	/** The owner's override: claim despite Scope overlaps (and nothing else). */
	force: boolean;
}

/** Another issue or PR whose Scope or changed files overlap the claim. */
export interface Conflict {
	kind: "issue" | "pull";
	number: number;
	title: string;
	overlaps: Overlap[];
}

export type ClaimVerdict =
	| { claim: true; scope: string[]; forcedConflicts: Conflict[] }
	| { claim: false; reasons: string[]; conflicts: Conflict[] };

/** Decides whether the issue can be claimed, and why not if it can't. */
export function checkClaim(context: ClaimContext): ClaimVerdict {
	const { issue } = context;
	const reasons: string[] = [];
	const ref = `#${issue.number}`;

	if (issue.state !== "open") reasons.push(`${ref} is closed.`);
	if (!CLAIMABLE_LABELS.some((label) => issue.labels.includes(label))) {
		reasons.push(`${ref} is not \`ready-for-agent\` or \`ready-for-human\`.`);
	}
	if (issue.labels.includes("in-progress")) {
		reasons.push(`${ref} is already \`in-progress\`.`);
	}
	if (issue.assignees.length > 0) {
		const who = issue.assignees.map((login) => `@${login}`).join(", ");
		reasons.push(`${ref} is already assigned to ${who}.`);
	}
	if (issue.openBlockers > 0) {
		const blockers =
			issue.openBlockers === 1
				? "1 open blocker"
				: `${issue.openBlockers} open blockers`;
		reasons.push(`${ref} has ${blockers}.`);
	}
	if (issue.labels.includes("touches-schema")) {
		for (const other of context.inProgress) {
			if (
				other.number !== issue.number &&
				other.labels.includes("touches-schema")
			) {
				reasons.push(
					`#${other.number} (${other.title}) is a \`touches-schema\` issue already in progress; only one at a time.`,
				);
			}
		}
	}

	const scope = parseScope(issue.body);
	if (scope === null) {
		reasons.push(
			`${ref} has no \`## Scope\` section: add a Scope section first.`,
		);
	} else if (scope.length === 0) {
		reasons.push(
			`${ref}'s Scope names no paths: list the files and folders it touches in backticks first.`,
		);
	}

	const conflicts = scope ? findConflicts(scope, context) : [];
	const overlapReasons = conflicts.map(describeConflict);

	if (reasons.length > 0 || scope === null) {
		return {
			claim: false,
			reasons: [...reasons, ...overlapReasons],
			conflicts,
		};
	}
	if (conflicts.length > 0 && !context.force) {
		return { claim: false, reasons: overlapReasons, conflicts };
	}
	return { claim: true, scope, forcedConflicts: conflicts };
}

function findConflicts(scope: string[], context: ClaimContext): Conflict[] {
	const conflicts: Conflict[] = [];
	for (const other of context.inProgress) {
		if (other.number === context.issue.number) continue;
		const overlaps = findOverlaps(scope, parseScope(other.body) ?? []);
		if (overlaps.length > 0) {
			conflicts.push({
				kind: "issue",
				number: other.number,
				title: other.title,
				overlaps,
			});
		}
	}
	for (const pull of context.openPulls) {
		const overlaps = findOverlaps(scope, pull.files);
		if (overlaps.length > 0) {
			conflicts.push({
				kind: "pull",
				number: pull.number,
				title: pull.title,
				overlaps,
			});
		}
	}
	return conflicts;
}

function describeConflict(conflict: Conflict): string {
	const state = conflict.kind === "issue" ? "is `in-progress`" : "is open";
	return `Scope overlaps ${conflictRef(conflict)} (${conflict.title}), which ${state}: ${sharedPaths(conflict)}.`;
}

function conflictRef(conflict: Conflict): string {
	return conflict.kind === "issue"
		? `#${conflict.number}`
		: `PR #${conflict.number}`;
}

function sharedPaths(conflict: Conflict): string {
	return conflict.overlaps
		.map(({ mine, theirs }) => (mine === theirs ? mine : `${mine} ↔ ${theirs}`))
		.join(", ");
}

// --- Command line: reads GitHub through `gh api` (REST only) ---------------

const REPO = "repos/{owner}/{repo}";
const PAGE = 100;

interface GitHubIssue {
	number: number;
	title: string;
	state: "open" | "closed";
	labels: { name: string }[];
	assignees: { login: string }[];
	body: string | null;
	pull_request?: unknown;
	issue_dependencies_summary?: { blocked_by: number };
}

function gh<T>(...args: string[]): T {
	const out = execFileSync("gh", ["api", ...args], {
		encoding: "utf8",
		stdio: ["ignore", "pipe", "inherit"],
		maxBuffer: 64 * 1024 * 1024,
	});
	return JSON.parse(out) as T;
}

/** Every page of a list endpoint (`--paginate` can stop after one page). */
function ghList<T>(path: string): T[] {
	const all: T[] = [];
	for (let page = 1; ; page++) {
		const sep = path.includes("?") ? "&" : "?";
		const items = gh<T[]>(`${path}${sep}per_page=${PAGE}&page=${page}`);
		all.push(...items);
		if (items.length < PAGE) return all;
	}
}

function snapshot(issue: GitHubIssue): IssueSnapshot {
	return {
		number: issue.number,
		title: issue.title,
		state: issue.state,
		labels: issue.labels.map((label) => label.name),
		assignees: issue.assignees.map((assignee) => assignee.login),
		openBlockers: issue.issue_dependencies_summary?.blocked_by ?? 0,
		body: issue.body ?? "",
	};
}

function loadContext(number: number, force: boolean): ClaimContext {
	const issue = snapshot(gh<GitHubIssue>(`${REPO}/issues/${number}`));
	const inProgress = ghList<GitHubIssue>(
		`${REPO}/issues?state=open&labels=in-progress`,
	)
		.filter((other) => !other.pull_request && other.number !== number)
		.map(snapshot);
	const openPulls = ghList<{ number: number; title: string }>(
		`${REPO}/pulls?state=open`,
	).map((pull) => ({
		number: pull.number,
		title: pull.title,
		files: ghList<{ filename: string }>(
			`${REPO}/pulls/${pull.number}/files`,
		).map((file) => file.filename),
	}));
	return { issue, inProgress, openPulls, force };
}

function forcedComment(conflict: Conflict, claimed: number): string {
	return [
		`#${claimed} was claimed with \`/claim --force\` although its Scope overlaps ${conflictRef(conflict)}.`,
		"",
		`Shared: ${sharedPaths(conflict)}`,
		"",
		"The owner chose to override the overlap; coordinate changes to these paths.",
	].join("\n");
}

function main(argv: string[]): number {
	const force = argv.includes("--force");
	const checkOnly = argv.includes("--check");
	const ref = argv.find((arg) => !arg.startsWith("--"));
	const number = Number(ref?.replace(/^#/, ""));
	if (!Number.isInteger(number) || number <= 0) {
		console.error("Usage: node scripts/claim.ts <issue> [--check] [--force]");
		return 2;
	}

	const context = loadContext(number, force);
	const verdict = checkClaim(context);
	const title = `#${number} ${context.issue.title}`;

	if (!verdict.claim) {
		console.log(`REFUSED: ${title} was not claimed.`);
		for (const reason of verdict.reasons) console.log(`- ${reason}`);
		if (verdict.conflicts.length > 0) {
			console.log(
				"Pick another ticket from the frontier (claimable issues with no overlap).",
			);
		}
		return 1;
	}

	const scope = verdict.scope.map((path) => `- ${path}`).join("\n");
	if (checkOnly) {
		console.log(`CLAIMABLE: ${title}\nScope:\n${scope}`);
		for (const conflict of verdict.forcedConflicts) {
			console.log(`--force would override: ${describeConflict(conflict)}`);
		}
		return 0;
	}

	const login = gh<{ login: string }>("user").login;
	gh(
		"-X",
		"POST",
		`${REPO}/issues/${number}/assignees`,
		"-f",
		`assignees[]=${login}`,
	);
	gh(
		"-X",
		"POST",
		`${REPO}/issues/${number}/labels`,
		"-f",
		"labels[]=in-progress",
	);
	for (const conflict of verdict.forcedConflicts) {
		const body = forcedComment(conflict, number);
		for (const target of [number, conflict.number]) {
			gh(
				"-X",
				"POST",
				`${REPO}/issues/${target}/comments`,
				"-f",
				`body=${body}`,
			);
		}
		console.log(`FORCED past: ${describeConflict(conflict)}`);
	}
	console.log(
		`CLAIMED: ${title}, assigned to @${login}, labelled \`in-progress\`.\nScope:\n${scope}`,
	);
	return 0;
}

if (
	process.argv[1] &&
	import.meta.url === pathToFileURL(process.argv[1]).href
) {
	try {
		process.exitCode = main(process.argv.slice(2));
	} catch (error) {
		console.error(
			`claim failed: ${error instanceof Error ? error.message : error}`,
		);
		process.exitCode = 2;
	}
}
