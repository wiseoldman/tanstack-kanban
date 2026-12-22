import { QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { moveCardFn, updateCardFn } from "#/features/cards/cards.functions";
import {
	addCardLabelFn,
	removeCardLabelFn,
} from "#/features/labels/labels.functions";
import { createQueryClient } from "#/query-client";

import { type BoardSearch, BoardView } from "./BoardView";
import { refreshView, viewKey } from "./board-queries";
import { useView } from "./instant-changes";

// The board view with a real cache, and only the server stood in for.
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
vi.mock("./boards.functions");
vi.mock("#/features/cards/cards.functions");
vi.mock("#/features/labels/labels.functions");
vi.mock("#/features/templates/templates.functions");

beforeEach(() => {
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
	cardId,
}: {
	query: {
		queryKey: string[];
		queryFn: () => Promise<typeof garden | null>;
	};
	cardId: string;
}) {
	const view = useView(query);
	const [search, setSearch] = useState<BoardSearch>({ card: cardId });
	return (
		view && (
			<BoardView
				kind="board"
				holder={holder}
				{...view}
				search={search}
				onSearch={(update) => setSearch(update)}
				rename={vi.fn()}
				remove={vi.fn()}
				leave={vi.fn()}
			/>
		)
	);
}

/** Shows the Board with a Card open. `refresh` reads what `server` holds. */
async function open(cardId: string) {
	const client = createQueryClient();
	const server = { now: garden };
	const query = {
		queryKey: viewKey(holder),
		queryFn: async () => server.now as typeof garden | null,
	};
	await client.fetchQuery(query);
	render(
		<QueryClientProvider client={client}>
			<Page query={query} cardId={cardId} />
		</QueryClientProvider>,
	);
	return {
		server,
		user: userEvent.setup(),
		refresh: () =>
			act(async () => {
				await refreshView(client, holder);
				await new Promise((done) => setTimeout(done, 5));
			}),
	};
}

const never = () => new Promise<never>(() => {});
const cardsIn = (column: string) =>
	within(screen.getByRole("list", { name: `Cards in ${column}`, hidden: true }))
		.queryAllByRole("button", { hidden: true })
		.map((button) => button.textContent);

describe("BoardView", () => {
	it("moves the open Card with Move to at once, in its Column and the counts", async () => {
		vi.mocked(moveCardFn).mockImplementation(never);
		const { user } = await open("dig");

		await user.click(screen.getByRole("button", { name: "Move to" }));
		await user.click(screen.getByRole("menuitemradio", { name: "Done" }));

		expect(cardsIn("Done")).toEqual(["Buy seeds", "Dig beds"]);
		expect(cardsIn("To do")).toEqual(["Sow peas"]);
		expect(screen.getByRole("dialog")).toHaveTextContent("In Done");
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
		await user.click(screen.getByRole("button", { name: "Labels" }));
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
		await user.click(screen.getByRole("button", { name: "Labels" }));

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
		expect(screen.getByRole("textbox", { name: "Description" })).toHaveValue(
			"Now.",
		);
		expect(screen.getByRole("dialog")).toHaveTextContent("In Done");
		await user.tab();
		expect(updateCardFn).toHaveBeenCalledWith({
			data: { cardId: "dig", title: "Dig beds deep" },
		});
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
