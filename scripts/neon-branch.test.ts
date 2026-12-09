import { describe, expect, test } from "vitest";

import {
	failureAnnotation,
	githubOutput,
	maskCommands,
	neonClient,
} from "./neon-branch.ts";

const NOW = new Date("2026-12-09T12:00:00Z");

interface FakeBranch {
	id: string;
	name: string;
	default?: boolean;
	parent_id?: string;
	expires_at?: string;
}

/**
 * An in-memory Neon project behind a `fetch`. It answers the few endpoints
 * the script uses, and records every request it gets. While `locked` is above
 * zero, each request is answered 423 (the project is busy) and uses one up.
 */
function fakeNeon(branches: FakeBranch[] = [{ id: "br-test", name: "test" }]) {
	const requests: { method: string; path: string; body?: unknown }[] = [];
	let nextId = 1;
	const state = { locked: 0 };

	const fetch = async (
		input: string | URL | Request,
		init?: RequestInit,
	): Promise<Response> => {
		const url = new URL(String(input));
		const method = init?.method ?? "GET";
		const body = init?.body ? JSON.parse(String(init.body)) : undefined;
		const prefix = "/api/v2/projects/proj-1";
		if (new Headers(init?.headers).get("Authorization") !== "Bearer key-1") {
			return json(401, { message: "unauthorized" });
		}
		const path = url.pathname.slice(prefix.length);
		requests.push({ method, path: `${path}${url.search}`, body });
		if (state.locked > 0) {
			state.locked--;
			return json(423, {
				code: "",
				message: "project already has running conflicting operations",
			});
		}

		if (method === "GET" && path === "") {
			return json(200, {
				project: { id: "proj-1", region_id: "aws-eu-central-1" },
			});
		}
		if (method === "GET" && path === "/branches") {
			return json(200, { branches });
		}
		if (method === "POST" && path === "/branches") {
			const branch = { id: `br-new-${nextId++}`, ...body.branch };
			branches.push(branch);
			return json(201, { branch });
		}
		const one = path.match(/^\/branches\/([^/]+)$/);
		const branch = one && branches.find((b) => b.id === one[1]);
		if (one && !branch) return json(404, { message: "branch not found" });
		if (method === "PATCH" && branch) {
			Object.assign(branch, body.branch);
			return json(200, { branch });
		}
		if (method === "DELETE" && branch) {
			branches.splice(branches.indexOf(branch), 1);
			return json(200, { branch });
		}
		const dbs = path.match(/^\/branches\/([^/]+)\/databases$/);
		if (method === "GET" && dbs) {
			return json(200, {
				databases: [{ name: "kanban db", owner_name: "kanban_owner" }],
			});
		}
		if (method === "GET" && path === "/connection_uri") {
			const q = url.searchParams;
			const host = q.get("pooled") === "true" ? "pooler" : "direct";
			return json(200, {
				uri: `postgresql://${q.get("role_name")}:pw@${q.get("branch_id")}-${host}.neon.tech/${encodeURIComponent(q.get("database_name") ?? "")}`,
			});
		}
		return json(500, { message: `fake has no ${method} ${path}` });
	};

	return { fetch, branches, requests, state };
}

function json(status: number, body: unknown): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { "Content-Type": "application/json" },
	});
}

function client(fetch: typeof globalThis.fetch, sleeps: number[] = []) {
	return neonClient({
		apiKey: "key-1",
		projectId: "proj-1",
		fetch,
		sleep: async (ms) => {
			sleeps.push(ms);
		},
		now: () => NOW,
	});
}

describe("region", () => {
	test("returns the region the project runs in", async () => {
		const neon = fakeNeon();

		expect(await client(neon.fetch).region()).toBe("aws-eu-central-1");
	});
});

describe("listBranches", () => {
	test("returns each branch's id and name, and which one is the root", async () => {
		const neon = fakeNeon([
			{ id: "br-root", name: "main", default: true },
			{ id: "br-test", name: "test", default: false, parent_id: "br-root" },
		]);

		expect(await client(neon.fetch).listBranches()).toEqual([
			{ id: "br-root", name: "main", default: true },
			{ id: "br-test", name: "test", default: false },
		]);
	});
});

describe("ensureBranch", () => {
	test("creates the branch from its parent when it does not exist, expiring in 7 days", async () => {
		const neon = fakeNeon();

		const result = await client(neon.fetch).ensureBranch({
			name: "preview/pr-42",
			parent: "test",
		});

		expect(result).toEqual({ id: "br-new-1", created: true });
		expect(neon.branches).toContainEqual({
			id: "br-new-1",
			name: "preview/pr-42",
			parent_id: "br-test",
			expires_at: "2026-12-16T12:00:00Z",
		});
		expect(neon.requests.find((r) => r.method === "POST")?.body).toMatchObject({
			endpoints: [{ type: "read_write" }],
		});
	});

	test("reuses a branch that already exists, moving its expiry to 7 days from now", async () => {
		const neon = fakeNeon([
			{ id: "br-test", name: "test" },
			{
				id: "br-42",
				name: "preview/pr-42",
				expires_at: "2026-12-10T00:00:00Z",
			},
		]);

		const result = await client(neon.fetch).ensureBranch({
			name: "preview/pr-42",
			parent: "test",
		});

		expect(result).toEqual({ id: "br-42", created: false });
		expect(neon.branches).toHaveLength(2);
		expect(neon.branches[1].expires_at).toBe("2026-12-16T12:00:00Z");
	});

	test("refuses to create a branch when its parent does not exist", async () => {
		const neon = fakeNeon([]);

		await expect(
			client(neon.fetch).ensureBranch({
				name: "preview/pr-42",
				parent: "test",
			}),
		).rejects.toThrow("Neon branch 'test' not found");
		expect(neon.branches).toEqual([]);
	});
});

describe("createBranch", () => {
	test("creates a branch from its parent that never expires, with its own compute", async () => {
		const neon = fakeNeon([{ id: "br-root", name: "production" }]);

		const id = await client(neon.fetch).createBranch({
			name: "test",
			parent: "production",
		});

		expect(id).toBe("br-new-1");
		expect(neon.branches).toContainEqual({
			id: "br-new-1",
			name: "test",
			parent_id: "br-root",
		});
		expect(neon.requests.find((r) => r.method === "POST")?.body).toMatchObject({
			endpoints: [{ type: "read_write" }],
		});
	});

	test("refuses when its parent does not exist", async () => {
		const neon = fakeNeon([]);

		await expect(
			client(neon.fetch).createBranch({ name: "test", parent: "production" }),
		).rejects.toThrow("Neon branch 'production' not found");
		expect(neon.branches).toEqual([]);
	});
});

describe("renameBranch", () => {
	test("gives the branch with that name a new name", async () => {
		const neon = fakeNeon([
			{ id: "br-root", name: "main", default: true },
			{ id: "br-test", name: "test" },
		]);

		await client(neon.fetch).renameBranch("main", "production");

		expect(neon.branches).toEqual([
			{ id: "br-root", name: "production", default: true },
			{ id: "br-test", name: "test" },
		]);
	});

	test("refuses when no branch has that name", async () => {
		const neon = fakeNeon();

		await expect(
			client(neon.fetch).renameBranch("main", "production"),
		).rejects.toThrow("Neon branch 'main' not found");
		expect(neon.branches).toEqual([{ id: "br-test", name: "test" }]);
	});
});

describe("connectionUris", () => {
	test("returns the pooled and the direct URI of the branch's database", async () => {
		const neon = fakeNeon([{ id: "br-42", name: "preview/pr-42" }]);

		const uris = await client(neon.fetch).connectionUris("br-42");

		expect(uris).toEqual({
			pooled: "postgresql://kanban_owner:pw@br-42-pooler.neon.tech/kanban%20db",
			direct: "postgresql://kanban_owner:pw@br-42-direct.neon.tech/kanban%20db",
		});
	});
});

describe("connectionUrisOf", () => {
	test("returns the URIs of the branch with that name", async () => {
		const neon = fakeNeon([{ id: "br-prod", name: "production" }]);

		expect(await client(neon.fetch).connectionUrisOf("production")).toEqual({
			pooled:
				"postgresql://kanban_owner:pw@br-prod-pooler.neon.tech/kanban%20db",
			direct:
				"postgresql://kanban_owner:pw@br-prod-direct.neon.tech/kanban%20db",
		});
	});

	test("refuses when no branch has that name", async () => {
		const neon = fakeNeon();

		await expect(
			client(neon.fetch).connectionUrisOf("production"),
		).rejects.toThrow("Neon branch 'production' not found");
	});
});

describe("deleteBranch", () => {
	test("deletes the branch with that name", async () => {
		const neon = fakeNeon([
			{ id: "br-test", name: "test" },
			{ id: "br-42", name: "preview/pr-42" },
		]);

		const result = await client(neon.fetch).deleteBranch("preview/pr-42");

		expect(result).toEqual({ deleted: "br-42" });
		expect(neon.branches).toEqual([{ id: "br-test", name: "test" }]);
	});

	test("reports nothing to delete when no branch has that name", async () => {
		const neon = fakeNeon();

		const result = await client(neon.fetch).deleteBranch("preview/pr-42");

		expect(result).toEqual({ deleted: null });
		expect(neon.branches).toEqual([{ id: "br-test", name: "test" }]);
	});

	test("reports nothing to delete when the branch expires between lookup and delete", async () => {
		const neon = fakeNeon([{ id: "br-42", name: "preview/pr-42" }]);
		const fetch: typeof globalThis.fetch = async (input, init) => {
			if (init?.method === "DELETE") neon.branches.length = 0;
			return neon.fetch(input, init);
		};

		const result = await client(fetch).deleteBranch("preview/pr-42");

		expect(result).toEqual({ deleted: null });
	});
});

describe("while the project is locked (423)", () => {
	test("each call waits 3 seconds and retries until it gets through", async () => {
		const neon = fakeNeon([
			{ id: "br-test", name: "test" },
			{ id: "br-42", name: "preview/pr-42" },
		]);
		const sleeps: number[] = [];
		neon.state.locked = 3;

		const result = await client(neon.fetch, sleeps).deleteBranch(
			"preview/pr-42",
		);

		expect(result).toEqual({ deleted: "br-42" });
		expect(sleeps).toEqual([3000, 3000, 3000]);
	});

	test("a call gives up after 10 attempts with Neon's status and message", async () => {
		const neon = fakeNeon();
		const sleeps: number[] = [];
		neon.state.locked = 100;

		await expect(
			client(neon.fetch, sleeps).ensureBranch({
				name: "preview/pr-42",
				parent: "test",
			}),
		).rejects.toThrow(
			"Neon API GET /branches returned 423: project already has running conflicting operations",
		);
		expect(neon.requests).toHaveLength(10);
		expect(sleeps).toHaveLength(9);
	});
});

describe("a failed call", () => {
	test("throws with Neon's status, code and message, without retrying", async () => {
		const neon = fakeNeon([{ id: "br-test", name: "test" }]);
		let posts = 0;
		const fetch: typeof globalThis.fetch = async (input, init) => {
			if (init?.method !== "POST") return neon.fetch(input, init);
			posts++;
			return json(422, {
				code: "BRANCHES_LIMIT_EXCEEDED",
				message: "branches limit exceeded",
			});
		};

		await expect(
			client(fetch).ensureBranch({ name: "preview/pr-42", parent: "test" }),
		).rejects.toThrow(
			"Neon API POST /branches returned 422: BRANCHES_LIMIT_EXCEEDED: branches limit exceeded",
		);
		expect(posts).toBe(1);
	});
});

describe("maskCommands", () => {
	test("masks the whole URI and its password, both as written and decoded", () => {
		expect(
			maskCommands("postgresql://owner:s3cr%2Ft@br-42.neon.tech/neondb"),
		).toEqual([
			"::add-mask::postgresql://owner:s3cr%2Ft@br-42.neon.tech/neondb",
			"::add-mask::s3cr%2Ft",
			"::add-mask::s3cr/t",
		]);
	});

	test("masks a password with nothing to decode once", () => {
		expect(maskCommands("postgresql://owner:pw@host/db")).toEqual([
			"::add-mask::postgresql://owner:pw@host/db",
			"::add-mask::pw",
		]);
	});
});

describe("githubOutput", () => {
	test("names the pooled URI database_url and the direct one direct_database_url", () => {
		expect(
			githubOutput({ pooled: "postgresql://p", direct: "postgresql://d" }),
		).toBe("database_url=postgresql://p\ndirect_database_url=postgresql://d\n");
	});
});

describe("failureAnnotation", () => {
	test("tells the author to free a preview when Neon's branch cap is hit", () => {
		const error = new Error(
			"Neon API POST /branches returned 422: BRANCHES_LIMIT_EXCEEDED: branches limit exceeded",
		);

		expect(failureAnnotation("ensure", "preview/pr-42", error)).toBe(
			"::error::preview databases full: close or unlabel a PR (Neon Free allows 10 branches).",
		);
	});

	test("names the branch and Neon's error otherwise", () => {
		const error = new Error("Neon API GET /branches returned 500: boom");

		expect(failureAnnotation("ensure", "preview/pr-42", error)).toBe(
			"::error::Could not create or reuse Neon branch preview/pr-42: Neon API GET /branches returned 500: boom",
		);
		expect(failureAnnotation("delete", "preview/pr-42", error)).toBe(
			"::error::Could not delete Neon branch preview/pr-42: Neon API GET /branches returned 500: boom",
		);
	});
});
