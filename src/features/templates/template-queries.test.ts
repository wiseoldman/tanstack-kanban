import { beforeEach, expect, it, vi } from "vitest";

import { createQueryClient } from "#/query-client";

import {
	loadTemplates,
	refreshTemplateList,
	templatesQuery,
} from "./template-queries";
import { getTemplates } from "./templates.functions";

vi.mock("./templates.functions", () => ({ getTemplates: vi.fn() }));

type Templates = Awaited<ReturnType<typeof getTemplates>>;

const named = (name: string) =>
	[{ id: "1", name, columnCount: 0, labelCount: 0 }] as Templates;

const server = vi.mocked(getTemplates);

beforeEach(() => server.mockReset());

it("fetches the Templates once, until a change refreshes them", async () => {
	const client = createQueryClient();
	server.mockResolvedValue(named("Before"));
	await loadTemplates(client);
	await loadTemplates(client);
	expect(server).toHaveBeenCalledOnce();

	server.mockResolvedValue(named("After"));
	await refreshTemplateList(client);
	await loadTemplates(client);

	expect(client.getQueryData(templatesQuery.queryKey)).toEqual(named("After"));
});
