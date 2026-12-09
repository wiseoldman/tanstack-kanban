/**
 * The preview deploy's Neon branch (ADR 0003), managed through the Neon API.
 * preview.yml calls it; it is the workflow's only way to reach Neon.
 *
 *   node scripts/neon-branch.ts ensure <branch> --parent <parent>
 *     Creates <branch> from <parent>, or reuses it if it exists, and moves its
 *     expiry to 7 days from now. Masks its pooled and direct connection URIs
 *     in the log and writes them to $GITHUB_OUTPUT as `database_url` and
 *     `direct_database_url`.
 *
 *   node scripts/neon-branch.ts delete <branch>
 *     Deletes <branch>; succeeds if there is none.
 *
 * Reads NEON_API_KEY and NEON_PROJECT_ID. Every call retries while the
 * project is locked (423). A failure fails the step with an `::error::`.
 *
 * The cleanup job runs it without `pnpm install`, so it imports only Node
 * built-ins, like branch-name.ts.
 */
import { appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

const NEON_API = "https://console.neon.tech/api/v2";
const EXPIRES_IN_DAYS = 7;
/** A locked project (423) is retried this many times in all, this far apart. */
const LOCKED_ATTEMPTS = 10;
const LOCKED_RETRY_MS = 3000;

/** An error status from the Neon API, with Neon's own code and message. */
export class NeonApiError extends Error {
	readonly status: number;

	constructor(method: string, path: string, status: number, body: string) {
		super(
			`Neon API ${method} ${path.split("?")[0]} returned ${status}${describe(body)}`,
		);
		this.name = "NeonApiError";
		this.status = status;
	}
}

/** `: <code>: <message>` from a Neon error body, or nothing if it has neither. */
function describe(body: string): string {
	try {
		const { code, message } = JSON.parse(body) as {
			code?: string;
			message?: string;
		};
		const parts = [code, message].filter(Boolean);
		return parts.length ? `: ${parts.join(": ")}` : "";
	} catch {
		return "";
	}
}

export interface NeonClientOptions {
	apiKey: string;
	projectId: string;
	fetch?: typeof globalThis.fetch;
	sleep?: (ms: number) => Promise<void>;
	now?: () => Date;
}

interface Branch {
	id: string;
	name: string;
}

/** A preview's branch after `ensureBranch`: `created` is false if it was reused. */
export interface EnsuredBranch {
	id: string;
	created: boolean;
}

export interface ConnectionUris {
	/** Through Neon's pooler, as the app uses at runtime. */
	pooled: string;
	/** Straight to the compute, for migrations. */
	direct: string;
}

export function neonClient(options: NeonClientOptions) {
	const fetch = options.fetch ?? globalThis.fetch;
	const now = options.now ?? (() => new Date());
	const sleep =
		options.sleep ??
		((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
	const projectUrl = `${NEON_API}/projects/${encodeURIComponent(options.projectId)}`;

	/**
	 * Calls the Neon API and returns the response body. Retries while the
	 * project is locked by another running operation (423); throws a
	 * NeonApiError on any other error status, or when the lock outlasts the
	 * retries.
	 */
	async function call<T>(
		method: string,
		path: string,
		body?: unknown,
	): Promise<T> {
		let response: Response;
		for (let attempt = 1; ; attempt++) {
			response = await fetch(`${projectUrl}${path}`, {
				method,
				headers: {
					Authorization: `Bearer ${options.apiKey}`,
					Accept: "application/json",
					"Content-Type": "application/json",
				},
				body: body === undefined ? undefined : JSON.stringify(body),
			});
			if (response.status !== 423 || attempt === LOCKED_ATTEMPTS) break;
			await sleep(LOCKED_RETRY_MS);
		}
		const text = await response.text();
		if (!response.ok) {
			throw new NeonApiError(method, path, response.status, text);
		}
		return JSON.parse(text) as T;
	}

	async function listBranches(): Promise<Branch[]> {
		const { branches } = await call<{ branches: Branch[] }>("GET", "/branches");
		return branches;
	}

	return {
		async ensureBranch({
			name,
			parent,
		}: {
			name: string;
			parent: string;
		}): Promise<EnsuredBranch> {
			const expiresAt = expiryFrom(now());
			const branches = await listBranches();
			const existing = branches.find((b) => b.name === name);
			if (existing) {
				await call("PATCH", `/branches/${existing.id}`, {
					branch: { expires_at: expiresAt },
				});
				return { id: existing.id, created: false };
			}
			const parentBranch = branches.find((b) => b.name === parent);
			if (!parentBranch) throw new Error(`Neon branch '${parent}' not found`);
			const { branch } = await call<{ branch: Branch }>("POST", "/branches", {
				branch: { name, parent_id: parentBranch.id, expires_at: expiresAt },
				endpoints: [{ type: "read_write" }],
			});
			return { id: branch.id, created: true };
		},

		/**
		 * The pooled URI, as the app uses at runtime, and the direct one, for
		 * migrations. The project has one database, inherited from test.
		 */
		async connectionUris(branchId: string): Promise<ConnectionUris> {
			const { databases } = await call<{
				databases: { name: string; owner_name: string }[];
			}>("GET", `/branches/${branchId}/databases`);
			const database = databases[0];
			if (!database) throw new Error(`Neon branch ${branchId} has no database`);
			const query = new URLSearchParams({
				branch_id: branchId,
				database_name: database.name,
				role_name: database.owner_name,
			});
			const uri = async (pooled: boolean) => {
				const { uri } = await call<{ uri: string }>(
					"GET",
					`/connection_uri?${query}&pooled=${pooled}`,
				);
				return uri;
			};
			return { pooled: await uri(true), direct: await uri(false) };
		},

		/** Deletes the branch named `name`; `deleted` is its id, or null if there was none. */
		async deleteBranch(name: string): Promise<{ deleted: string | null }> {
			const branch = (await listBranches()).find((b) => b.name === name);
			if (!branch) return { deleted: null };
			try {
				await call("DELETE", `/branches/${branch.id}`);
			} catch (error) {
				// The branch expired between the lookup and the delete.
				if (error instanceof NeonApiError && error.status === 404) {
					return { deleted: null };
				}
				throw error;
			}
			return { deleted: branch.id };
		},
	};
}

/** Seven days on, to the second, in the `Z` form Neon accepts. */
function expiryFrom(date: Date): string {
	const expires = new Date(
		date.getTime() + EXPIRES_IN_DAYS * 24 * 60 * 60 * 1000,
	);
	return expires.toISOString().replace(/\.\d{3}Z$/, "Z");
}

/** Neon words the branch cap as a branches limit; other quotas don't match. */
const BRANCH_LIMIT = /branch(es)?[ _]*limit|limit.*branch/i;

/**
 * The workflow commands that hide a connection URI, and its password on its
 * own (as written and decoded), from the rest of the job's log. GitHub keeps
 * `::add-mask::` lines themselves out of the log.
 */
export function maskCommands(uri: string): string[] {
	const secrets = [uri];
	const password = new URL(uri).password;
	if (password) secrets.push(password, decodeURIComponent(password));
	return [...new Set(secrets)].map((secret) => `::add-mask::${secret}`);
}

/** The `$GITHUB_OUTPUT` lines the deploy job's later steps read. */
export function githubOutput(uris: ConnectionUris): string {
	return `database_url=${uris.pooled}\ndirect_database_url=${uris.direct}\n`;
}

/** The `::error::` annotation for a failed `ensure` or `delete`. */
export function failureAnnotation(
	command: "ensure" | "delete",
	name: string,
	error: unknown,
): string {
	const message = error instanceof Error ? error.message : String(error);
	if (command === "ensure" && BRANCH_LIMIT.test(message)) {
		return "::error::preview databases full: close or unlabel a PR (Neon Free allows 10 branches).";
	}
	const action = command === "ensure" ? "create or reuse" : "delete";
	return `::error::Could not ${action} Neon branch ${name}: ${message}`;
}

const USAGE =
	"Usage: node scripts/neon-branch.ts ensure <branch> --parent <parent> | delete <branch>";

async function main(argv: string[]): Promise<number> {
	const { values, positionals } = parseArgs({
		args: argv,
		allowPositionals: true,
		options: { parent: { type: "string" } },
	});
	const [command, name] = positionals;
	const { NEON_API_KEY, NEON_PROJECT_ID, GITHUB_OUTPUT } = process.env;
	if (
		positionals.length !== 2 ||
		!(command === "delete" || (command === "ensure" && values.parent))
	) {
		console.error(USAGE);
		return 2;
	}
	if (!NEON_API_KEY || !NEON_PROJECT_ID) {
		console.error("NEON_API_KEY and NEON_PROJECT_ID must be set.");
		return 2;
	}
	if (command === "ensure" && !GITHUB_OUTPUT) {
		console.error("GITHUB_OUTPUT must be set: the URIs are written there.");
		return 2;
	}
	const neon = neonClient({ apiKey: NEON_API_KEY, projectId: NEON_PROJECT_ID });

	try {
		if (command === "delete") {
			const { deleted } = await neon.deleteBranch(name);
			console.log(
				deleted
					? `Deleted Neon branch ${name} (${deleted}).`
					: `No Neon branch ${name} (never created, or already expired).`,
			);
			return 0;
		}

		const parent = values.parent as string;
		const branch = await neon.ensureBranch({ name, parent });
		console.log(
			branch.created
				? `Created Neon branch ${name} (${branch.id}) from ${parent}.`
				: `Reusing Neon branch ${name} (${branch.id}).`,
		);
		const uris = await neon.connectionUris(branch.id);
		for (const line of [
			...maskCommands(uris.pooled),
			...maskCommands(uris.direct),
		]) {
			console.log(line);
		}
		appendFileSync(GITHUB_OUTPUT as string, githubOutput(uris));
		return 0;
	} catch (error) {
		console.log(failureAnnotation(command, name, error));
		return 1;
	}
}

if (
	process.argv[1] &&
	import.meta.url === pathToFileURL(process.argv[1]).href
) {
	main(process.argv.slice(2)).then(
		(code) => {
			process.exitCode = code;
		},
		(error: unknown) => {
			console.error(String(error));
			process.exitCode = 1;
		},
	);
}
