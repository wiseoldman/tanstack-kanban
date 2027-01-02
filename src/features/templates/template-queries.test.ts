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
	await loadTemplates(client, "w1");
	await loadTemplates(client, "w1");
	expect(server).toHaveBeenCalledOnce();

	server.mockResolvedValue(named("After"));
	await refreshTemplateList(client);
	await loadTemplates(client, "w1");

	expect(client.getQueryData(templatesQuery("w1").queryKey)).toEqual(
		named("After"),
	);
});

it("fetches a cached list again at once, not trusting a fetch from before the change", async () => {
	const client = createQueryClient();
	server.mockResolvedValueOnce(named("Before"));
	await loadTemplates(client, "w1");
	let answer = (_: Templates) => {};
	server.mockReturnValueOnce(
		new Promise((resolve) => {
			answer = resolve;
		}),
	);
	const old = client.fetchQuery({ ...templatesQuery("w1"), staleTime: 0 });
	await vi.waitFor(() => expect(server).toHaveBeenCalledTimes(2));

	server.mockResolvedValueOnce(named("After"));
	const refreshed = refreshTemplateList(client);
	answer(named("Before"));
	await Promise.all([refreshed, old]);

	expect(client.getQueryData(templatesQuery("w1").queryKey)).toEqual(
		named("After"),
	);
});
