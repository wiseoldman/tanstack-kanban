/**
 * `/claim <issue>`: the safe way to take a ticket.
 *
 *   node scripts/claim.ts <issue> [--check] [--force] [--unattended]
 *
 * Refuses (claims nothing, exit 1) when the issue isn't claimable or its Scope
 * overlaps an `in-progress` issue or an open PR's changed files. Otherwise it
 * assigns the current `gh` user and adds `in-progress` (exit 0); if the label
 * fails, it takes the assign back (exit 2). `--check` only reports. `--force`
 * is the owner's override for Scope overlaps only, and comments on both
 * sides; agents never pass it unless the human asks. `--unattended` accepts
 * only `ready-for-agent`, for agents no human is watching.
 */
import { pathToFileURL } from "node:url";

import {
	type ClaimGitHub,
	ghGitHub,
	type IssueSnapshot,
	type ListedIssue,
	PAGE_SIZE,
} from "./claim-github.ts";

const CLAIMABLE_LABELS = ["ready-for-agent", "ready-for-human"];
/** `--unattended`: `ready-for-human` needs a person, and nobody is watching. */
const UNATTENDED_LABELS = ["ready-for-agent"];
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

export type { IssueSnapshot };

/** An open pull request and the files it changes. */
export interface PullSnapshot {
	number: number;
	title: string;
	files: string[];
}

export interface ClaimContext {
	/** The issue to claim. */
	issue: IssueSnapshot;
	/** Every other open `in-progress` issue: no PRs, and not `issue` itself. */
	inProgress: IssueSnapshot[];
	openPulls: PullSnapshot[];
	/** The owner's override: claim despite Scope overlaps (and nothing else). */
	force: boolean;
	/**
	 * Claiming for an agent no human is watching (the @claude responder): only
	 * `ready-for-agent` will do, since `ready-for-human` needs a person.
	 */
	unattended: boolean;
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
	const accepted = context.unattended ? UNATTENDED_LABELS : CLAIMABLE_LABELS;
	if (!accepted.some((label) => issue.labels.includes(label))) {
		const names = accepted.map((label) => `\`${label}\``).join(" or ");
		const why = context.unattended ? ", which an unattended claim needs" : "";
		reasons.push(`${ref} is not ${names}${why}.`);
	}
	if (issue.labels.includes("in-progress")) {
		reasons.push(`${ref} is already \`in-progress\`.`);
	}
	if (issue.assignees.length > 0) {
		const who = issue.assignees.map((login) => `@${login}`).join(", ");
		reasons.push(`${ref} is already assigned to ${who}.`);
	}
	if (issue.openBlockers === null) {
		reasons.push(
			`GitHub did not return ${ref}'s open-blocker count, so claim can't tell whether it is blocked.`,
		);
	} else if (issue.openBlockers > 0) {
		const blockers =
			issue.openBlockers === 1
				? "1 open blocker"
				: `${issue.openBlockers} open blockers`;
		reasons.push(`${ref} has ${blockers}.`);
	}
	if (issue.labels.includes("touches-schema")) {
		for (const other of context.inProgress) {
			if (other.labels.includes("touches-schema")) {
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

// --- Command line: reads and writes GitHub through a `ClaimGitHub` --------

/** Where claim prints: `log` for the verdict, `error` for failures. */
export interface Output {
	log(line: string): void;
	error(line: string): void;
}

/** Every page of a list, fetched until a page comes back short. */
function allPages<T>(fetchPage: (page: number) => T[]): T[] {
	const all: T[] = [];
	for (let page = 1; ; page++) {
		const items = fetchPage(page);
		all.push(...items);
		if (items.length < PAGE_SIZE) return all;
	}
}

function snapshot({ isPullRequest: _, ...issue }: ListedIssue): IssueSnapshot {
	return issue;
}

const USAGE =
	"Usage: node scripts/claim.ts <issue> [--check] [--force] [--unattended]";

interface Flags {
	force: boolean;
	checkOnly: boolean;
	unattended: boolean;
}

function loadContext(
	github: ClaimGitHub,
	number: number,
	{ force, unattended }: Pick<Flags, "force" | "unattended">,
): ClaimContext {
	const issue = snapshot(github.issue(number));
	// The one place PRs and the issue being claimed are left out.
	const inProgress = allPages((page) => github.inProgress(page))
		.filter((other) => !other.isPullRequest && other.number !== number)
		.map(snapshot);
	const openPulls = allPages((page) => github.openPulls(page)).map((pull) => ({
		...pull,
		files: allPages((page) => github.pullFiles(pull.number, page)),
	}));
	return { issue, inProgress, openPulls, force, unattended };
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

/**
 * Runs `/claim` with the command-line arguments `argv` and returns its exit
 * code: 0 claimed (or claimable with `--check`), 1 refused, 2 bad arguments
 * or a GitHub failure.
 */
export function runClaim(
	argv: string[],
	github: ClaimGitHub,
	output: Output = console,
): number {
	const flags: Flags = {
		force: argv.includes("--force"),
		checkOnly: argv.includes("--check"),
		unattended: argv.includes("--unattended"),
	};
	const ref = argv.find((arg) => !arg.startsWith("--"));
	const number = Number(ref?.replace(/^#/, ""));
	if (!Number.isInteger(number) || number <= 0) {
		output.error(USAGE);
		return 2;
	}

	try {
		return claim(github, output, number, flags);
	} catch (error) {
		output.error(`claim failed: ${message(error)}`);
		return 2;
	}
}

function message(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

/**
 * Takes back an assign whose `in-progress` label never landed, so a failed
 * claim leaves the issue as it was. Returns the line that says how it went.
 */
function undoAssign(
	github: ClaimGitHub,
	number: number,
	login: string,
): string {
	try {
		github.unassign(number, login);
		return `Undid the claim: unassigned @${login} from #${number}, which is as it was before.`;
	} catch (error) {
		return `Could not undo the claim: #${number} is still assigned to @${login} without \`in-progress\`; unassign @${login} by hand (${message(error)}).`;
	}
}

function claim(
	github: ClaimGitHub,
	output: Output,
	number: number,
	flags: Flags,
): number {
	const context = loadContext(github, number, flags);
	const verdict = checkClaim(context);
	const title = `#${number} ${context.issue.title}`;

	if (!verdict.claim) {
		output.log(`REFUSED: ${title} was not claimed.`);
		for (const reason of verdict.reasons) output.log(`- ${reason}`);
		if (verdict.conflicts.length > 0) {
			output.log(
				"Pick another ticket from the frontier (claimable issues with no overlap).",
			);
		}
		return 1;
	}

	const scope = verdict.scope.map((path) => `- ${path}`).join("\n");
	if (flags.checkOnly) {
		output.log(`CLAIMABLE: ${title}\nScope:\n${scope}`);
		for (const conflict of verdict.forcedConflicts) {
			output.log(`--force would override: ${describeConflict(conflict)}`);
		}
		return 0;
	}

	const login = github.currentUser();
	github.assign(number, login);
	try {
		github.addLabel(number, "in-progress");
	} catch (error) {
		output.error(`claim failed: ${message(error)}`);
		output.error(undoAssign(github, number, login));
		return 2;
	}
	for (const conflict of verdict.forcedConflicts) {
		const body = forcedComment(conflict, number);
		for (const target of [number, conflict.number]) {
			github.comment(target, body);
		}
		output.log(`FORCED past: ${describeConflict(conflict)}`);
	}
	output.log(
		`CLAIMED: ${title}, assigned to @${login}, labelled \`in-progress\`.\nScope:\n${scope}`,
	);
	return 0;
}

if (
	process.argv[1] &&
	import.meta.url === pathToFileURL(process.argv[1]).href
) {
	process.exitCode = runClaim(process.argv.slice(2), ghGitHub());
}
