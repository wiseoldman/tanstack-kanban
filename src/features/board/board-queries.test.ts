import { beforeEach, describe, expect, it, vi } from "vitest";

import { createQueryClient } from "#/query-client";

import {
	boardQuery,
	boardsQuery,
	expireView,
	loadBoards,
	loadQuery,
	refreshBoardLists,
} from "./board-queries";
import { getBoard, getBoards } from "./boards.functions";

vi.mock("./boards.functions", () => ({
	getBoard: vi.fn(),
	getBoards: vi.fn(),
}));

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
			await loadBoards(client, "w1", "active");
			await loadBoards(client, "w1", "archived");
		}

		expect(client.getQueryData(boardsQuery("w1", "active").queryKey)).toEqual(
			named("Current"),
		);
		expect(client.getQueryData(boardsQuery("w1", "archived").queryKey)).toEqual(
			named("Old"),
		);
		expect(server).toHaveBeenCalledTimes(2);
	});
});

describe("refreshBoardLists", () => {
	it("makes the next visit to either list wait for the new one", async () => {
		const client = createQueryClient();
		server.mockResolvedValue(named("Before"));
		await loadBoards(client, "w1", "active");
		await loadBoards(client, "w1", "archived");

		await refreshBoardLists(client);
		server.mockResolvedValue(named("After"));
		await loadBoards(client, "w1", "active");
		await loadBoards(client, "w1", "archived");

		expect(client.getQueryData(boardsQuery("w1", "active").queryKey)).toEqual(
			named("After"),
		);
		expect(client.getQueryData(boardsQuery("w1", "archived").queryKey)).toEqual(
			named("After"),
		);
	});

	it("doesn't fetch a list no page is showing", async () => {
		const client = createQueryClient();
		server.mockResolvedValue(named("Before"));
		await loadBoards(client, "w1", "active");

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
		const visit = loadBoards(client, "w1", "active");
		await vi.waitFor(() => expect(server).toHaveBeenCalled());

		await refreshBoardLists(client);
		answer(named("Before"));
		await visit;
		server.mockResolvedValue(named("After"));

		await vi.waitFor(async () => {
			await loadBoards(client, "w1", "active");
			expect(client.getQueryData(boardsQuery("w1", "active").queryKey)).toEqual(
				named("After"),
			);
		});
	});
});

describe("expireView", () => {
	it("makes the next visit fetch the Board, even if a refresh from before the change was under way", async () => {
		const client = createQueryClient();
		const read = vi.mocked(getBoard);
		const garden = { board: { name: "Garden" } };
		read.mockResolvedValueOnce(garden as never);
		const query = boardQuery("garden");
		await loadQuery(client, query);
		let answer = (_: unknown) => {};
		read.mockReturnValueOnce(
			new Promise((resolve) => {
				answer = resolve;
			}) as never,
		);
		const refresh = client.fetchQuery({ ...query, staleTime: 0 });
		await vi.waitFor(() => expect(read).toHaveBeenCalledTimes(2));

		// Deleted meanwhile.
		await expireView(client, { boardId: "garden" });
		answer(garden);
		await refresh;
		read.mockResolvedValueOnce(null);

		expect(await loadQuery(client, query)).toBeNull();
	});
});
