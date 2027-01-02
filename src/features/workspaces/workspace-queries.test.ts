import { beforeEach, describe, expect, it, vi } from "vitest";

import { createQueryClient } from "#/query-client";

import { readRememberedWorkspace } from "./remembered";
import {
	currentWorkspaceIdQuery,
	loadCurrentWorkspace,
	showWorkspace,
} from "./workspace-queries";
import { getWorkspaces } from "./workspaces.functions";

vi.mock("./workspaces.functions", () => ({ getWorkspaces: vi.fn() }));
vi.mock("./remembered", () => ({ readRememberedWorkspace: vi.fn() }));

const personal = { id: "w1", name: "Personal" };
const work = { id: "w2", name: "Work" };
const server = vi.mocked(getWorkspaces);
const remembered = vi.mocked(readRememberedWorkspace);

beforeEach(() => {
	server.mockReset().mockResolvedValue([personal, work]);
	remembered.mockReset();
});

const current = (client: ReturnType<typeof createQueryClient>) =>
	client.getQueryData(currentWorkspaceIdQuery.queryKey);

describe("loadCurrentWorkspace", () => {
	it("starts in the remembered Workspace", async () => {
		remembered.mockReturnValue("w2");

		expect(await loadCurrentWorkspace(createQueryClient())).toBe("w2");
	});

	it.each([undefined, "someone-elses"])(
		"starts in the oldest when %s is remembered",
		async (id) => {
			remembered.mockReturnValue(id);

			expect(await loadCurrentWorkspace(createQueryClient())).toBe("w1");
		},
	);

	it("keeps this tab's Workspace when another tab remembers a new one", async () => {
		const client = createQueryClient();
		await loadCurrentWorkspace(client);
		remembered.mockReturnValue("w2");

		expect(await loadCurrentWorkspace(client)).toBe("w1");
	});
});

describe("showWorkspace", () => {
	it("switches to the page's Workspace, also while the first one loads", async () => {
		const client = createQueryClient();

		await Promise.all([
			showWorkspace(client, "w2"),
			loadCurrentWorkspace(client),
		]);

		expect(current(client)).toBe("w2");
	});

	it("reads the list again for a Workspace made since", async () => {
		const client = createQueryClient();
		await loadCurrentWorkspace(client);
		server.mockResolvedValue([personal, work, { id: "w3", name: "New" }]);

		await showWorkspace(client, "w3");

		expect(await loadCurrentWorkspace(client)).toBe("w3");
	});
});
