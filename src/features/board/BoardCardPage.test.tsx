import { QueryClientProvider } from "@tanstack/react-query";
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	RouterProvider,
} from "@tanstack/react-router";
import {
	act,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getActivity } from "#/features/activity/activity.functions";
import { CARD_DESCRIPTION_MAX_LENGTH } from "#/features/cards/card-text";
import {
	deleteCardFn,
	moveCardFn,
	updateCardFn,
} from "#/features/cards/cards.functions";
import { descriptionBox } from "#/features/cards/description-testing";
import { addCardLabelFn } from "#/features/labels/labels.functions";
import { createQueryClient } from "#/query-client";

import { BoardCardPage } from "./BoardCardPage";
import { refreshView, viewKey } from "./board-queries";
import { getBoard } from "./boards.functions";

// A Card's page with a real cache and router, and only the server stood in for.
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("#/features/activity/activity.functions");
vi.mock("./boards.functions");
vi.mock("#/features/cards/cards.functions");
vi.mock("#/features/comments/comments.functions");
vi.mock("#/features/labels/labels.functions");
vi.mock("#/features/templates/templates.functions");

const card = (number: number, columnId: string, title: string) => ({
	id: `card-${number}`,
	identifier: `GAR-${number}`,
	columnId,
	title,
	description: "",
	dueOn: null as string | null,
	labelIds: [] as string[],
});
const garden = {
	board: { id: "b1", name: "Garden", key: "GAR", archivedAt: null },
	columns: [
		{ id: "todo", name: "To do" },
		{ id: "done", name: "Done" },
	],
	cards: [
		card(1, "todo", "Dig beds"),
		card(2, "todo", "Sow peas"),
		card(3, "done", "Buy seeds"),
	],
	labels: [{ id: "bugs", name: "Bugs", color: "red" as const }],
};
type Garden = typeof garden;

beforeEach(() => {
	vi.mocked(getActivity).mockResolvedValue({ lines: [], older: null });
	vi.stubGlobal("scrollTo", vi.fn());
	vi.mocked(updateCardFn).mockResolvedValue(undefined as never);
	vi.mocked(deleteCardFn).mockResolvedValue(undefined as never);
});
afterEach(() => {
	vi.unstubAllGlobals();
	vi.resetAllMocks();
});

/** Opens the page at `identifier`. `server.now` is what the server holds. */
async function open(identifier: string, now: Garden | null = garden) {
	const server = { now };
	vi.mocked(getBoard).mockImplementation((async () => server.now) as never);
	const client = createQueryClient();
	client.setQueryData(viewKey({ boardId: "b1" }), now);
	const root = createRootRoute();
	const router = createRouter({
		routeTree: root.addChildren([
			createRoute({
				getParentRoute: () => root,
				path: "/boards/$boardId",
				component: () => <h1>The Board</h1>,
			}),
			createRoute({
				getParentRoute: () => root,
				path: "/sign-in",
				component: () => <h1>Sign in</h1>,
			}),
			createRoute({
				getParentRoute: () => root,
				path: "/boards/$boardId/cards/$card",
				component: () => (
					<BoardCardPage
						boardId="b1"
						identifier={identifier}
						leave={() =>
							router.navigate({
								to: "/boards/$boardId",
								params: { boardId: "b1" },
								ignoreBlocker: true,
							})
						}
					/>
				),
			}),
		]),
		history: createMemoryHistory({
			initialEntries: [`/boards/b1/cards/${identifier}`],
		}),
	});
	await act(() => router.load());
	render(
		<QueryClientProvider client={client}>
			<RouterProvider router={router} />
		</QueryClientProvider>,
	);
	return {
		server,
		user: userEvent.setup(),
		signedOut: () => act(() => router.navigate({ to: "/sign-in" })),
		path: () => router.state.location.pathname,
		refresh: () => act(() => refreshView(client, { boardId: "b1" })),
	};
}

const titleBox = () => screen.getByRole("textbox", { name: "Title" });
const boardLink = () => screen.getByRole("link", { name: "Garden" });
const never = () => new Promise<never>(() => {});

describe("BoardCardPage", () => {
	it("shows the Card at its identifier, in any case, as the page's heading", async () => {
		await open("gar-2");

		expect(
			screen
				.getAllByRole("heading", { level: 1 })
				.map((heading) => heading.textContent),
		).toEqual(["Sow peas"]);
		expect(titleBox()).toHaveValue("Sow peas");
		expect(screen.getByText("GAR-2")).toBeInTheDocument();
		expect(boardLink()).toHaveAttribute("href", "/boards/b1");
		expect(
			screen.getByRole("button", { name: "Column: To do" }),
		).toBeInTheDocument();
		expect(document.title).toBe("GAR-2 Sow peas · TanStack Kanban");
	});

	it("moves the Card to the bottom of the Column picked", async () => {
		vi.mocked(moveCardFn).mockImplementation(never);
		const { user } = await open("GAR-1");

		await user.click(screen.getByRole("button", { name: "Column: To do" }));
		await user.click(screen.getByRole("menuitemradio", { name: "Done" }));

		expect(
			screen.getByRole("button", { name: "Column: Done" }),
		).toBeInTheDocument();
		await waitFor(() =>
			expect(moveCardFn).toHaveBeenCalledWith({
				data: { cardId: "card-1", columnId: "done", toIndex: 1 },
			}),
		);
	});

	it("unticks a Label whose save fails, and says so", async () => {
		vi.mocked(addCardLabelFn).mockRejectedValue(new Error("down"));
		const { user } = await open("GAR-1");

		await user.click(screen.getByRole("button", { name: "Add labels" }));
		await user.click(screen.getByRole("checkbox", { name: "Bugs" }));

		await waitFor(() =>
			expect(toast.error).toHaveBeenCalledWith(
				"Couldn't change the card's labels. Try again.",
			),
		);
		expect(screen.getByRole("checkbox", { name: "Bugs" })).not.toBeChecked();
	});

	it("copies its own address from the ⋯ menu", async () => {
		const { user } = await open("gar-2");

		await user.click(screen.getByRole("button", { name: "Card actions" }));
		await user.click(screen.getByRole("menuitem", { name: "Copy link" }));

		expect(await navigator.clipboard.readText()).toBe(
			`${window.location.origin}/boards/b1/cards/GAR-2`,
		);
	});

	it("says Card not found, with a link to the Board, for an unknown identifier or an id", async () => {
		await open("card-1");

		expect(
			screen.getByRole("heading", { level: 1, name: "Card not found" }),
		).toBeInTheDocument();
		expect(boardLink()).toHaveAttribute("href", "/boards/b1");
	});

	it("says Board not found, and nothing else, without the Board", async () => {
		await open("GAR-1", null);

		expect(
			screen.getByRole("heading", { level: 1, name: "Board not found" }),
		).toBeInTheDocument();
		expect(screen.queryByRole("link")).not.toBeInTheDocument();
	});

	it("says Card not found once the Card is deleted elsewhere", async () => {
		const { server, refresh } = await open("GAR-1");

		server.now = { ...garden, cards: garden.cards.slice(1) };
		await refresh();

		expect(
			await screen.findByRole("heading", { name: "Card not found" }),
		).toBeInTheDocument();
	});
});

describe("a save that fails on the Card's page", () => {
	it("keeps the typed title and says so", async () => {
		vi.mocked(updateCardFn).mockRejectedValue(new Error("down"));
		const { user } = await open("GAR-1");

		await user.type(titleBox(), " deep{Enter}");

		await waitFor(() =>
			expect(toast.error).toHaveBeenCalledWith(
				"Couldn't save the title. Try again.",
			),
		);
		expect(titleBox()).toHaveValue("Dig beds deep");
	});

	it("puts the Card back in its Column and says so", async () => {
		vi.mocked(moveCardFn).mockRejectedValue(new Error("down"));
		const { user } = await open("GAR-1");

		await user.click(screen.getByRole("button", { name: "Column: To do" }));
		await user.click(screen.getByRole("menuitemradio", { name: "Done" }));

		await waitFor(() =>
			expect(toast.error).toHaveBeenCalledWith(
				"Couldn't move the card, so it's back where it was.",
			),
		);
		expect(
			screen.getByRole("button", { name: "Column: To do" }),
		).toBeInTheDocument();
	});
});

describe("deleting the Card on its page", () => {
	async function confirmDelete(user: ReturnType<typeof userEvent.setup>) {
		await user.click(screen.getByRole("button", { name: "Card actions" }));
		await user.click(screen.getByRole("menuitem", { name: "Delete card" }));
		await user.click(screen.getByRole("button", { name: "Delete" }));
	}

	it("goes to the Board once it is deleted", async () => {
		const { user, path } = await open("GAR-1");

		await confirmDelete(user);

		expect(
			await screen.findByRole("heading", { name: "The Board" }),
		).toBeInTheDocument();
		expect(path()).toBe("/boards/b1");
		expect(deleteCardFn).toHaveBeenCalledWith({ data: { cardId: "card-1" } });
	});

	it("stays, and says so, when it can't be deleted", async () => {
		vi.mocked(deleteCardFn).mockRejectedValue(new Error("down"));
		const { user, path } = await open("GAR-1");

		await confirmDelete(user);

		await waitFor(() =>
			expect(toast.error).toHaveBeenCalledWith(
				"Couldn't delete the card. Try again.",
			),
		);
		expect(titleBox()).toHaveValue("Dig beds");
		expect(path()).toBe("/boards/b1/cards/GAR-1");
	});
});

describe("leaving the Card's page", () => {
	it("asks while a changed comment isn't saved, and stays in its box", async () => {
		vi.mocked(getActivity).mockResolvedValue({
			lines: [
				{
					id: "1",
					kind: "comment",
					userName: "Ada",
					from: null,
					to: "One",
					at: new Date(),
					edited: false,
				},
			],
			older: null,
		});
		const { user, path } = await open("GAR-1");
		await user.click(
			await screen.findByRole("button", { name: "Comment actions" }),
		);
		await user.click(screen.getByRole("menuitem", { name: "Edit" }));
		const box = await screen.findByRole("textbox", { name: "Edit comment" });
		await waitFor(() => expect(box).toHaveFocus());
		await user.keyboard(" more");

		await user.click(boardLink());
		expect(await question()).toHaveAccessibleDescription(
			"A comment you changed isn't saved. If you leave now, your changes are lost.",
		);
		await user.click(screen.getByRole("button", { name: "Stay" }));
		await waitFor(() => expect(box).toHaveFocus());
		expect(box).toHaveTextContent("One more");
		expect(path()).toBe("/boards/b1/cards/GAR-1");

		await user.click(boardLink());
		await question();
		await user.click(screen.getByRole("button", { name: "Leave" }));
		await waitFor(() => expect(path()).toBe("/boards/b1"));
	});

	const tooLong = "x".repeat(CARD_DESCRIPTION_MAX_LENGTH + 1);
	const question = () =>
		screen.findByRole("alertdialog", { name: "Leave without saving?" });
	/** Leaves without a click, which would take focus from the box and save. */
	const pressBoardLink = () => fireEvent.click(boardLink());

	it("saves a changed title that is still in its box", async () => {
		const { user, path } = await open("GAR-1");
		await user.type(titleBox(), " deep");

		pressBoardLink();

		await waitFor(() => expect(path()).toBe("/boards/b1"));
		expect(updateCardFn).toHaveBeenCalledWith({
			data: { cardId: "card-1", title: "Dig beds deep" },
		});
	});

	it("asks before losing a description that is too long, and stays on Stay", async () => {
		const { user, path } = await open("GAR-1", {
			...garden,
			cards: [{ ...card(1, "todo", "Dig beds"), description: tooLong }],
		});
		await descriptionBox();

		pressBoardLink();
		await question();
		await user.click(screen.getByRole("button", { name: "Stay" }));

		expect(path()).toBe("/boards/b1/cards/GAR-1");
		await waitFor(async () => expect(await descriptionBox()).toHaveFocus());
		expect(updateCardFn).not.toHaveBeenCalled();
	});

	it("doesn't ask on the way to sign-in, when the session is already over", async () => {
		const { signedOut, path } = await open("GAR-1", {
			...garden,
			cards: [{ ...card(1, "todo", "Dig beds"), description: tooLong }],
		});

		await signedOut();

		expect(path()).toBe("/sign-in");
		expect(updateCardFn).not.toHaveBeenCalled();
	});

	it("leaves without the description on Leave", async () => {
		const { user, path } = await open("GAR-1", {
			...garden,
			cards: [{ ...card(1, "todo", "Dig beds"), description: tooLong }],
		});

		pressBoardLink();
		await question();
		await user.click(screen.getByRole("button", { name: "Leave" }));

		await waitFor(() => expect(path()).toBe("/boards/b1"));
		expect(updateCardFn).not.toHaveBeenCalled();
	});
});
