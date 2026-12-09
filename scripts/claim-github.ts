/**
 * The GitHub that `/claim` reads and writes, with two adapters: `ghGitHub`
 * calls `gh api` (REST only), and `FakeGitHub` keeps everything in memory for
 * tests. List methods return one page of `PAGE_SIZE`; `claim.ts` walks them.
 */
import { execFileSync } from "node:child_process";

export const PAGE_SIZE = 100;

/** What `/claim` needs to know about an issue. */
export interface IssueSnapshot {
	number: number;
	title: string;
	state: "open" | "closed";
	labels: string[];
	assignees: string[];
	/**
	 * Open native blockers (`issue_dependencies_summary.blocked_by`), or `null`
	 * when GitHub didn't return the count.
	 */
	openBlockers: number | null;
	body: string;
}

/** An issue as the issues endpoint lists it, which includes pull requests. */
export interface ListedIssue extends IssueSnapshot {
	isPullRequest: boolean;
}

export interface PullSummary {
	number: number;
	title: string;
}

export interface ClaimGitHub {
	issue(number: number): ListedIssue;
	/** One page of open issues and PRs labelled `in-progress`. */
	inProgress(page: number): ListedIssue[];
	/** One page of open pull requests. */
	openPulls(page: number): PullSummary[];
	/** One page of the paths a pull request changes. */
	pullFiles(pull: number, page: number): string[];
	/** The login of the authenticated user. */
	currentUser(): string;
	assign(issue: number, login: string): void;
	unassign(issue: number, login: string): void;
	addLabel(issue: number, label: string): void;
	comment(issue: number, body: string): void;
}

// --- gh adapter ------------------------------------------------------------

const REPO = "repos/{owner}/{repo}";

interface RestIssue {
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

function pagedPath(path: string, page: number): string {
	const sep = path.includes("?") ? "&" : "?";
	return `${path}${sep}per_page=${PAGE_SIZE}&page=${page}`;
}

function listed(issue: RestIssue): ListedIssue {
	return {
		number: issue.number,
		title: issue.title,
		state: issue.state,
		labels: issue.labels.map((label) => label.name),
		assignees: issue.assignees.map((assignee) => assignee.login),
		openBlockers: issue.issue_dependencies_summary?.blocked_by ?? null,
		body: issue.body ?? "",
		isPullRequest: issue.pull_request !== undefined,
	};
}

/** The real GitHub, through `gh api` on the current repository. */
export function ghGitHub(): ClaimGitHub {
	const send = (method: "POST" | "DELETE", path: string, field: string) =>
		gh("-X", method, `${REPO}/${path}`, "-f", field);
	const post = (path: string, field: string) => send("POST", path, field);
	return {
		issue: (number) => listed(gh<RestIssue>(`${REPO}/issues/${number}`)),
		inProgress: (page) =>
			gh<RestIssue[]>(
				pagedPath(`${REPO}/issues?state=open&labels=in-progress`, page),
			).map(listed),
		openPulls: (page) =>
			gh<PullSummary[]>(pagedPath(`${REPO}/pulls?state=open`, page)).map(
				({ number, title }) => ({ number, title }),
			),
		pullFiles: (pull, page) =>
			gh<{ filename: string }[]>(
				pagedPath(`${REPO}/pulls/${pull}/files`, page),
			).map((file) => file.filename),
		currentUser: () => gh<{ login: string }>("user").login,
		assign: (issue, login) =>
			post(`issues/${issue}/assignees`, `assignees[]=${login}`),
		unassign: (issue, login) =>
			send("DELETE", `issues/${issue}/assignees`, `assignees[]=${login}`),
		addLabel: (issue, label) =>
			post(`issues/${issue}/labels`, `labels[]=${label}`),
		comment: (issue, body) => post(`issues/${issue}/comments`, `body=${body}`),
	};
}

// --- In-memory fake --------------------------------------------------------

export type Write =
	| { kind: "assign"; issue: number; login: string }
	| { kind: "unassign"; issue: number; login: string }
	| { kind: "label"; issue: number; label: string }
	| { kind: "comment"; issue: number; body: string };

export interface FakePull extends PullSummary {
	files: string[];
}

export interface FakeRepo {
	issues: ListedIssue[];
	pulls?: FakePull[];
	/** The authenticated user; `octocat` when left out. */
	login?: string;
	/** Kinds of write that fail like a `gh` error, writing nothing. */
	failing?: Write["kind"][];
}

/**
 * A repository held in memory. Unknown issues fail like `gh` does on a 404.
 * Every write that succeeds changes the issue it names and is recorded, in
 * order, in `writes`; kinds listed in `failing` throw instead.
 */
export class FakeGitHub implements ClaimGitHub {
	readonly writes: Write[] = [];
	private readonly repo: FakeRepo;

	constructor(repo: FakeRepo) {
		this.repo = structuredClone(repo);
	}

	issue(number: number): ListedIssue {
		const found = this.repo.issues.find((issue) => issue.number === number);
		if (!found) throw notFound("issue", number);
		return structuredClone(found);
	}

	inProgress(page: number): ListedIssue[] {
		return onPage(
			this.repo.issues.filter(
				(issue) =>
					issue.state === "open" && issue.labels.includes("in-progress"),
			),
			page,
		).map((issue) => structuredClone(issue));
	}

	openPulls(page: number): PullSummary[] {
		return onPage(this.repo.pulls ?? [], page).map(({ number, title }) => ({
			number,
			title,
		}));
	}

	pullFiles(pull: number, page: number): string[] {
		const found = this.repo.pulls?.find((p) => p.number === pull);
		if (!found) throw notFound("pull", pull);
		return onPage(found.files, page);
	}

	currentUser(): string {
		return this.repo.login ?? "octocat";
	}

	assign(issue: number, login: string): void {
		this.write({ kind: "assign", issue, login });
	}

	unassign(issue: number, login: string): void {
		this.write({ kind: "unassign", issue, login });
	}

	addLabel(issue: number, label: string): void {
		this.write({ kind: "label", issue, label });
	}

	comment(issue: number, body: string): void {
		this.write({ kind: "comment", issue, body });
	}

	private write(write: Write): void {
		if (this.repo.failing?.includes(write.kind)) {
			throw new Error(`gh: ${write.kind} failed on issue ${write.issue}`);
		}
		const target = this.repo.issues.find(
			(issue) => issue.number === write.issue,
		);
		switch (write.kind) {
			case "assign":
				target?.assignees.push(write.login);
				break;
			case "unassign":
				if (target) {
					target.assignees = target.assignees.filter(
						(login) => login !== write.login,
					);
				}
				break;
			case "label":
				target?.labels.push(write.label);
				break;
			case "comment":
				break;
		}
		this.writes.push(write);
	}
}

function notFound(kind: "issue" | "pull", number: number): Error {
	return new Error(`gh: Not Found (HTTP 404) for ${kind} ${number}`);
}

function onPage<T>(items: T[], page: number): T[] {
	return items.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
}
