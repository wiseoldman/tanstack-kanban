import { QueryClientProvider } from "@tanstack/react-query";
import {
	createMemoryHistory,
	createRootRoute,
	createRouter,
	RouterContextProvider,
} from "@tanstack/react-router";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getActivity } from "#/features/activity/activity.functions";
import { moveCardFn, updateCardFn } from "#/features/cards/cards.functions";
import { descriptionBox } from "#/features/cards/description-testing";
import {
	addCardLabelFn,
	createLabelFn,
	removeCardLabelFn,
} from "#/features/labels/labels.functions";
import { createQueryClient } from "#/query-client";

import type { BoardKind } from "./BoardPage";
import { type BoardSearch, BoardView, validateBoardSearch } from "./BoardView";
import { refreshView, viewKey } from "./board-queries";
import { useView } from "./instant-changes";

// The board view with a real cache, and only the server stood in for.
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
vi.mock("#/features/activity/activity.functions");
vi.mock("./boards.functions");
vi.mock("#/features/cards/cards.functions");
vi.mock("#/features/labels/labels.functions");
vi.mock("#/features/templates/templates.functions");

beforeEach(() => {
	vi.mocked(getActivity).mockResolvedValue({ lines: [], older: null });
	vi.stubGlobal("matchMedia", (query: string) => ({
		matches: false,
		media: query,
		addEventListener: () => {},
		removeEventListener: () => {},
	}));
});
afterEach(() => {
	vi.unstubAllGlobals();
	vi.clearAllMocks();
});

const holder = { boardId: "garden" };
const card = (id: string, columnId: string, title: string) => ({
	id,
	columnId,
	title,
	description: "",
	labelIds: [] as string[],
});
const garden = {
	name: "Garden",
	columns: [
		{ id: "todo", name: "To do" },
		{ id: "done", name: "Done" },
	],
	cards: [
		card("dig", "todo", "Dig beds"),
		card("sow", "todo", "Sow peas"),
		card("buy", "done", "Buy seeds"),
	],
	labels: [
		{ id: "bugs", name: "Bugs", color: "red" as const },
		{ id: "weeds", name: "Weeds", color: "green" as const },
	],
};

/** The Board's page, without its route: the open Card is in state. */
function Page({
	query,
	initial,
	onAddress,
	kind,
}: {
	kind: BoardKind;
	query: {
		queryKey: string[];
		queryFn: () => Promise<typeof garden | null>;
	};
	initial: BoardSearch;
	onAddress: (cardPage: string | undefined) => void;
}) {
	const view = useView(query);
	const [search, setSearch] = useState(initial);
	return (
		view && (
			<>
				<output data-testid="search">{JSON.stringify(search)}</output>
				<BoardView
					kind={kind}
					holder={kind === "board" ? holder : { templateId: "garden" }}
					{...view}
					search={search}
					onSearch={(update, _replace, cardPage) => {
						setSearch(update);
						onAddress(cardPage);
					}}
					rename={vi.fn()}
					remove={vi.fn()}
					leave={vi.fn()}
				/>
			</>
		)
	);
}

/** Shows the Board with a Card open. `refresh` reads what `server` holds. */
const open = (cardId: string) => show({ card: cardId });

/** Shows the Board at these search params, which `searchNow` then reads. */
async function show(
	initial: BoardSearch,
	board = garden,
	kind: BoardKind = "board",
) {
	const client = createQueryClient();
	const server = { now: board };
	const onAddress = vi.fn();
	const query = {
		queryKey: viewKey(holder),
		queryFn: async () => server.now as typeof garden | null,
	};
	await client.fetchQuery(query);
	// Only for the open Card's links to its page, which no test follows.
	const router = createRouter({
		routeTree: createRootRoute(),
		history: createMemoryHistory(),
	});
	render(
		<QueryClientProvider client={client}>
			<RouterContextProvider router={router}>
				<Page
					kind={kind}
					query={query}
					initial={initial}
					onAddress={onAddress}
				/>
			</RouterContextProvider>
		</QueryClientProvider>,
	);
	return {
		server,
		/** The Card page each change of the URL showed the address of, if any. */
		addresses: () => onAddress.mock.calls.map(([cardPage]) => cardPage),
		user: userEvent.setup(),
		refresh: () =>
			act(async () => {
				await refreshView(client, holder);
				await new Promise((done) => setTimeout(done, 5));
			}),
	};
}

const searchNow = () =>
	JSON.parse(screen.getByTestId("search").textContent ?? "") as BoardSearch;
const never = () => new Promise<never>(() => {});
const cardsIn = (column: string) =>
	within(screen.getByRole("list", { name: `Cards in ${column}`, hidden: true }))
		.queryAllByRole("button", { hidden: true })
		.map((button) => button.textContent);

describe("BoardView", () => {
	it("moves the open Card at once, in its Column, the side panel and the counts", async () => {
		vi.mocked(moveCardFn).mockImplementation(never);
		const { user } = await open("dig");

		await user.click(screen.getByRole("button", { name: "Column: To do" }));
		await user.click(screen.getByRole("menuitemradio", { name: "Done" }));

		expect(cardsIn("Done")).toEqual(["Buy seeds", "Dig beds"]);
		expect(cardsIn("To do")).toEqual(["Sow peas"]);
		expect(
			screen.getByRole("button", { name: "Column: Done" }),
		).toBeInTheDocument();
		const count = (name: string) =>
			within(screen.getByRole("listitem", { name, hidden: true })).getByText(
				/^\d+ cards?$/,
			).textContent;
		expect(count("To do")).toBe("1 card");
		expect(count("Done")).toBe("2 cards");
	});

	it("keeps the ticks the User left after quick clicks on slow saves", async () => {
		vi.mocked(addCardLabelFn).mockImplementation(never);
		vi.mocked(removeCardLabelFn).mockImplementation(never);
		const { user } = await open("dig");
		await user.click(
			screen.getByRole("button", { name: /^(Labels:|Add labels)/ }),
		);
		const box = (name: string) => screen.getByRole("checkbox", { name });

		for (const name of ["Bugs", "Bugs", "Bugs", "Weeds", "Weeds"]) {
			await user.click(box(name));
		}

		expect(box("Bugs")).toBeChecked();
		expect(box("Weeds")).not.toBeChecked();
	});

	it("unticks a box whose save fails, and says so", async () => {
		vi.mocked(addCardLabelFn).mockRejectedValue(new Error("down"));
		const { user } = await open("dig");
		await user.click(
			screen.getByRole("button", { name: /^(Labels:|Add labels)/ }),
		);

		await user.click(screen.getByRole("checkbox", { name: "Bugs" }));

		await vi.waitFor(() =>
			expect(toast.error).toHaveBeenCalledWith(
				"Couldn't change the card's labels. Try again.",
			),
		);
		expect(screen.getByRole("checkbox", { name: "Bugs" })).not.toBeChecked();
	});

	it("keeps what is typed in the open Card through a refresh, and saves it", async () => {
		vi.mocked(updateCardFn).mockImplementation(never);
		const { server, user, refresh } = await open("dig");
		const title = screen.getByRole("textbox", { name: "Title" });
		await user.type(title, " deep");

		server.now = {
			...garden,
			cards: [{ ...card("dig", "done", "Dig here"), description: "Now." }],
		};
		await refresh();

		expect(title).toHaveValue("Dig beds deep");
		expect(await descriptionBox()).toHaveTextContent("Now.");
		expect(
			screen.getByRole("button", { name: "Column: Done" }),
		).toBeInTheDocument();
		await user.tab();
		expect(updateCardFn).toHaveBeenCalledWith({
			data: { cardId: "dig", title: "Dig beds deep" },
		});
	});

	it("loads only the open Card's activity, and again after each kind of change", async () => {
		vi.mocked(updateCardFn).mockResolvedValue(undefined as never);
		vi.mocked(moveCardFn).mockResolvedValue(undefined as never);
		vi.mocked(addCardLabelFn).mockResolvedValue(undefined as never);
		vi.mocked(createLabelFn).mockResolvedValue({ id: "new" } as never);
		const { user } = await show({});
		expect(getActivity).not.toHaveBeenCalled();
		await user.click(screen.getByRole("button", { name: /Dig beds/ }));
		expect(getActivity).toHaveBeenLastCalledWith({
			data: { cardId: "dig", show: "all", before: undefined },
		});
		const loadedAgain = () =>
			vi.waitFor(() => {
				expect(getActivity).toHaveBeenCalled();
				vi.mocked(getActivity).mockClear();
			});
		await loadedAgain();

		await user.type(screen.getByRole("textbox", { name: "Title" }), "!{Enter}");
		await loadedAgain();

		await user.click(screen.getByRole("button", { name: "Column: To do" }));
		await user.click(screen.getByRole("menuitemradio", { name: "Done" }));
		await loadedAgain();

		await user.click(
			screen.getByRole("button", { name: /^(Labels:|Add labels)/ }),
		);
		await user.click(screen.getByRole("checkbox", { name: "Bugs" }));
		await loadedAgain();

		await user.type(
			screen.getByRole("textbox", { name: "New label" }),
			"Slugs{Enter}",
		);
		await loadedAgain();
	});

	it("has no activity on a Template, whose Card opens without it", async () => {
		await show({ card: "dig" }, garden, "template");

		expect(screen.getByRole("dialog")).toBeInTheDocument();
		expect(
			screen.queryByRole("region", { name: "Comments and activity" }),
		).toBeNull();
		expect(getActivity).not.toHaveBeenCalled();
	});

	it("closes the dialog of a Card deleted elsewhere", async () => {
		const { server, refresh } = await open("dig");
		expect(screen.getByRole("dialog")).toBeInTheDocument();

		server.now = { ...garden, cards: garden.cards.slice(1) };
		await refresh();

		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
		expect(cardsIn("To do")).toEqual(["Sow peas"]);
	});
});

describe("the Board's views in the URL", () => {
	it("keeps the Label filter when switching, and starts on the current month", async () => {
		const { user } = await show({ labels: "bugs" });

		await user.click(screen.getByRole("tab", { name: "Calendar" }));
		expect(searchNow()).toEqual({ labels: "bugs", view: "calendar" });

		await user.click(screen.getByRole("button", { name: "Next month" }));
		await user.click(screen.getByRole("button", { name: "Next month" }));
		expect(searchNow().month).toMatch(/^\d{4}-\d{2}$/);

		await user.click(screen.getByRole("tab", { name: "Board" }));
		expect(searchNow()).toEqual({ labels: "bugs" });
	});

	// The router passes on what validateSearch leaves out.
	it("shows the Columns at an unknown view", async () => {
		await show({ view: "week" } as unknown as BoardSearch);

		expect(cardsIn("To do")).toHaveLength(2);
	});

	it("shows the current month at an unknown month", async () => {
		await show({ view: "calendar", month: "2026-13" });

		expect(screen.getByText(/, today$/)).toBeInTheDocument();
	});

	it("leaves out a view or a month that isn't one", () => {
		expect(validateBoardSearch({ view: "calendar", month: "2026-12" })).toEqual(
			{ view: "calendar", month: "2026-12" },
		);
		expect(validateBoardSearch({ view: "week", month: "2026-13" })).toEqual({});
		expect(validateBoardSearch({ view: "board" })).toEqual({});
	});
});

describe("the address of an open Card", () => {
	const numbered = {
		...garden,
		cards: garden.cards.map((card, index) => ({
			...card,
			identifier: `GAR-${index + 1}`,
		})),
	};
	const face = (title: string) =>
		screen.getByRole("button", { name: new RegExp(title) });

	it("is its page's while the dialog a click opened is there, and the Board's after", async () => {
		const { user, addresses } = await show({}, numbered);

		await user.click(face("Sow peas"));
		expect(searchNow().card).toBe("GAR-2");
		expect(addresses()).toEqual(["GAR-2"]);

		await user.keyboard("{Escape}");
		expect(searchNow().card).toBeUndefined();
		expect(addresses()).toEqual(["GAR-2", undefined]);
	});

	it("is the Board's again once the open Card is deleted elsewhere", async () => {
		const { server, user, refresh, addresses } = await show({}, numbered);
		await user.click(face("Dig beds"));

		server.now = { ...numbered, cards: numbered.cards.slice(1) };
		await refresh();

		expect(searchNow()).toEqual({});
		expect(addresses()).toEqual(["GAR-1", undefined]);
	});

	it("stays as it is for a link to a Card that isn't there", async () => {
		const { refresh, addresses } = await show({ card: "GAR-9" }, numbered);

		await refresh();

		expect(searchNow()).toEqual({ card: "GAR-9" });
		expect(addresses()).toEqual([]);
	});

	it("is the Board's for a Card without an identifier, as on a Template", async () => {
		const { user, addresses } = await show({});

		await user.click(face("Sow peas"));

		expect(searchNow().card).toBe("sow");
		expect(addresses()).toEqual([undefined]);
	});

	it("is the Board's for a new view, month or Label filter", async () => {
		const { user, addresses } = await show({ labels: "bugs" }, numbered);

		await user.click(screen.getByRole("button", { name: "Clear filter" }));
		await user.click(screen.getByRole("tab", { name: "Calendar" }));
		await user.click(screen.getByRole("button", { name: "Next month" }));

		expect(searchNow()).toEqual({
			view: "calendar",
			month: expect.any(String),
		});
		expect(new Set(addresses())).toEqual(new Set([undefined]));
	});
});
