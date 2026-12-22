import { beforeEach, describe, expect, it, vi } from "vitest";

import { createQueryClient } from "#/query-client";

import { boardsQuery, loadBoards, refreshBoardLists } from "./board-queries";
import { getBoards } from "./boards.functions";

vi.mock("./boards.functions", () => ({ getBoards: vi.fn() }));

type Boards = Awaited<ReturnType<typeof getBoards>>;

/** What the server answers for a list holding one Board with this name. */
const named = (name: string) => [{ id: "1", name, cardCount: 0 }] as Boards;

const server = vi.mocked(getBoards);

beforeEach(() => server.mockReset());

describe("loadBoards", () => {
	it("fetches Active and Archived separately, each once", async () => {
		const client = createQueryClient();
		server.mockImplementation(async (options) =>
			named(options?.data?.archived ? "Old" : "Current"),
		);

		for (let visit = 0; visit < 2; visit++) {
			await loadBoards(client, "active");
			await loadBoards(client, "archived");
		}

		expect(client.getQueryData(boardsQuery("active").queryKey)).toEqual(
			named("Current"),
		);
		expect(client.getQueryData(boardsQuery("archived").queryKey)).toEqual(
			named("Old"),
		);
		expect(server).toHaveBeenCalledTimes(2);
	});
});

describe("refreshBoardLists", () => {
	it("makes the next visit to either list wait for the new one", async () => {
		const client = createQueryClient();
		server.mockResolvedValue(named("Before"));
		await loadBoards(client, "active");
		await loadBoards(client, "archived");

		await refreshBoardLists(client);
		server.mockResolvedValue(named("After"));
		await loadBoards(client, "active");
		await loadBoards(client, "archived");

		expect(client.getQueryData(boardsQuery("active").queryKey)).toEqual(
			named("After"),
		);
		expect(client.getQueryData(boardsQuery("archived").queryKey)).toEqual(
			named("After"),
		);
	});

	it("doesn't fetch a list no page is showing", async () => {
		const client = createQueryClient();
		server.mockResolvedValue(named("Before"));
		await loadBoards(client, "active");

		await refreshBoardLists(client);

		expect(server).toHaveBeenCalledOnce();
	});

	it("doesn't trust a list that was already on its way during the change", async () => {
		const client = createQueryClient();
		let answer = (_: Boards) => {};
		server.mockReturnValueOnce(
			new Promise<Boards>((resolve) => {
				answer = resolve;
			}),
		);
		const visit = loadBoards(client, "active");
		await vi.waitFor(() => expect(server).toHaveBeenCalled());

		await refreshBoardLists(client);
		answer(named("Before"));
		await visit;
		server.mockResolvedValue(named("After"));

		await vi.waitFor(async () => {
			await loadBoards(client, "active");
			expect(client.getQueryData(boardsQuery("active").queryKey)).toEqual(
				named("After"),
			);
		});
	});
});
