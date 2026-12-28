import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	RouterContextProvider,
} from "@tanstack/react-router";
import {
	act,
	createEvent,
	fireEvent,
	render,
	screen,
	within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";

import { type CardActions, CardDialog, type CommentEdits } from "./CardDialog";
import { descriptionBox, typeDescription } from "./description-testing";
import { toDay } from "./due-date";

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const card = {
	id: "dig",
	columnId: "todo",
	title: "Dig beds",
	description: "Front and back.",
};
const columns = [
	{ id: "todo", name: "To do" },
	{ id: "doing", name: "Doing" },
	{ id: "done", name: "Done" },
];

function actions(overrides: Partial<CardActions> = {}): CardActions {
	return {
		update: vi.fn(async () => {}),
		moveTo: vi.fn(),
		delete: vi.fn(async () => {}),
		close: vi.fn(),
		...overrides,
	};
}

/** A router on the Board, for the dialog's links to the Card's page. */
function boardRouter() {
	const root = createRootRoute();
	return createRouter({
		routeTree: root.addChildren([
			createRoute({ getParentRoute: () => root, path: "/boards/$boardId" }),
			createRoute({
				getParentRoute: () => root,
				path: "/boards/$boardId/cards/$card",
			}),
		]),
		history: createMemoryHistory({ initialEntries: ["/", "/boards/b1"] }),
	});
}

/** The dialog of a Card on a Board, which has an identifier and a page. */
function renderOnBoard(
	changes: Partial<ComponentProps<typeof CardDialog>["card"]> = {},
	commentEdits?: CommentEdits,
) {
	const given = actions();
	const router = boardRouter();
	render(
		<RouterContextProvider router={router}>
			<CardDialog
				card={{ ...card, identifier: "GAR-7", ...changes }}
				boardId="b1"
				columns={columns}
				actions={given}
				commentEdits={commentEdits}
			/>
		</RouterContextProvider>,
	);
	return {
		actions: given,
		user: userEvent.setup(),
		history: router.history,
	};
}

function renderDialog(given = actions()) {
	render(<CardDialog card={card} columns={columns} actions={given} />);
	return { actions: given, user: userEvent.setup() };
}

const titleBox = () => screen.getByRole("textbox", { name: "Title" });

/** What the side panel shows for one of its names. */
const detail = (name: string) => screen.getByRole("group", { name });
const columnButton = () =>
	within(detail("Column")).getByRole("button", { name: /^Column: / });

/** Picks an item from the ⋯ menu. */
async function pick(user: ReturnType<typeof userEvent.setup>, name: string) {
	await user.click(screen.getByRole("button", { name: "Card actions" }));
	await user.click(screen.getByRole("menuitem", { name }));
}

describe("CardDialog", () => {
	it("shows the Card's title, description and Column", async () => {
		renderDialog();

		expect(
			screen.getByRole("dialog", { name: "Dig beds" }),
		).toBeInTheDocument();
		expect(titleBox()).toHaveValue("Dig beds");
		expect(await descriptionBox()).toHaveTextContent("Front and back.");
		expect(columnButton()).toHaveTextContent("To do");
	});

	it("shows the Card identifier", () => {
		renderOnBoard();

		expect(screen.getByText("GAR-7")).toBeInTheDocument();
		expect(screen.getByRole("dialog")).toHaveAccessibleDescription("GAR-7");
	});

	it("shows no identifier for a Card without one, like a Template's", () => {
		render(
			<CardDialog
				card={{ ...card, identifier: null }}
				columns={columns}
				actions={actions()}
			/>,
		);

		expect(screen.queryByText(/-\d+$/)).not.toBeInTheDocument();
	});

	it("opens on the Card, not in its title: typing doesn't replace the title", async () => {
		const { actions, user } = renderDialog();

		await vi.waitFor(() =>
			expect(screen.getByRole("dialog", { name: "Dig beds" })).toHaveFocus(),
		);
		await user.keyboard("x");

		expect(titleBox()).toHaveValue("Dig beds");
		const box = titleBox() as HTMLInputElement;
		expect(box.selectionStart).toBe(box.selectionEnd);
		expect(actions.update).not.toHaveBeenCalled();
	});

	it("saves a new title, trimmed, on Enter", async () => {
		const { actions, user } = renderDialog();

		await user.clear(titleBox());
		await user.type(titleBox(), " Dig two beds {Enter}");

		expect(actions.update).toHaveBeenCalledOnce();
		expect(actions.update).toHaveBeenCalledWith({ title: "Dig two beds" });
	});

	it("saves a new title when leaving the box, and never a blank or unchanged one", async () => {
		const { actions, user } = renderDialog();

		await user.click(titleBox());
		await user.tab();
		expect(actions.update).not.toHaveBeenCalled();

		await user.clear(titleBox());
		await user.tab();
		expect(actions.update).not.toHaveBeenCalled();
		expect(titleBox()).toHaveValue("Dig beds");

		await user.type(titleBox(), "!");
		await user.tab();
		expect(actions.update).toHaveBeenCalledWith({ title: "Dig beds!" });
	});

	it("saves the description when leaving the box", async () => {
		const { actions, user } = renderDialog();

		await typeDescription(user, "{Enter}Use the fork.");
		expect(actions.update).not.toHaveBeenCalled();
		await user.tab();

		expect(actions.update).toHaveBeenCalledWith({
			description: "Front and back.\n\nUse the fork.",
		});
	});

	it("saves nothing when the description is opened, left and closed unedited", async () => {
		// The editor writes a list with "-".
		const given = actions();
		const user = userEvent.setup();
		render(
			<CardDialog
				card={{ ...card, description: "* Fork\n* Spade\n" }}
				columns={columns}
				actions={given}
			/>,
		);

		await user.click(await descriptionBox());
		await user.tab();
		await user.click(screen.getByRole("button", { name: "Close" }));

		expect(given.close).toHaveBeenCalled();
		expect(given.update).not.toHaveBeenCalled();
	});

	it("neither saves nor closes over a description that is too long", async () => {
		const given = actions();
		const user = userEvent.setup();
		render(
			<CardDialog
				card={{ ...card, description: "a".repeat(10_000) }}
				columns={columns}
				actions={given}
			/>,
		);

		await typeDescription(user, "b");
		await user.tab();
		await user.click(screen.getByRole("button", { name: "Close" }));

		expect(toast.error).toHaveBeenCalledWith(
			"The description is too long to save. Shorten it first.",
		);
		expect(given.close).not.toHaveBeenCalled();
		expect(given.update).not.toHaveBeenCalled();

		await typeDescription(user, "{Control>}a{/Control}Front.");
		await user.click(screen.getByRole("button", { name: "Close" }));

		expect(given.update).toHaveBeenCalledExactlyOnceWith({
			description: "Front.",
		});
		expect(given.close).toHaveBeenCalled();
	});

	it("moves the Card to the Column picked in the side panel", async () => {
		const { actions, user } = renderDialog();

		await user.click(columnButton());
		const menu = screen.getByRole("menu");
		expect(
			within(menu)
				.getAllByRole("menuitemradio")
				.map((item) => item.textContent),
		).toEqual(["To do", "Doing", "Done"]);
		expect(
			within(menu).getByRole("menuitemradio", { name: "To do" }),
		).toBeChecked();
		await user.click(within(menu).getByRole("menuitemradio", { name: "Done" }));

		expect(actions.moveTo).toHaveBeenCalledExactlyOnceWith("done");
	});

	it("doesn't move the Card when its own Column is picked", async () => {
		const { actions, user } = renderDialog();

		await user.click(columnButton());
		await user.click(screen.getByRole("menuitemradio", { name: "To do" }));

		expect(actions.moveTo).not.toHaveBeenCalled();
	});

	it("deletes the Card from the ⋯ menu, only after confirming", async () => {
		const { actions, user } = renderDialog();

		await pick(user, "Delete card");
		const confirm = screen.getByRole("alertdialog", {
			name: "Delete this card?",
		});
		await user.click(within(confirm).getByRole("button", { name: "Cancel" }));
		expect(actions.delete).not.toHaveBeenCalled();
		await vi.waitFor(() =>
			expect(
				screen.getByRole("button", { name: "Card actions" }),
			).toHaveFocus(),
		);

		await pick(user, "Delete card");
		await user.click(
			within(screen.getByRole("alertdialog")).getByRole("button", {
				name: "Delete",
			}),
		);
		expect(actions.delete).toHaveBeenCalledOnce();
	});

	it("says so when the Card can't be deleted", async () => {
		const { user } = renderDialog(
			actions({ delete: vi.fn(() => Promise.reject(new Error("down"))) }),
		);

		await pick(user, "Delete card");
		await user.click(screen.getByRole("button", { name: "Delete" }));

		expect(toast.error).toHaveBeenCalledWith(
			"Couldn't delete the card. Try again.",
		);
	});

	it.each([
		["the ⋯ menu", "Card actions"],
		["the Column list", "Column: To do"],
	])("closes only %s on Escape", async (_, name) => {
		const { actions, user } = renderDialog();

		await user.click(screen.getByRole("button", { name }));
		expect(screen.getByRole("menu")).toBeInTheDocument();
		await user.keyboard("{Escape}");

		expect(screen.queryByRole("menu")).not.toBeInTheDocument();
		expect(actions.close).not.toHaveBeenCalled();
		await vi.waitFor(() =>
			expect(screen.getByRole("button", { name })).toHaveFocus(),
		);
	});

	it("saves unsaved edits when it closes, before closing", async () => {
		const { actions, user } = renderDialog();

		await user.type(titleBox(), "!");
		await typeDescription(user, " Soon.");
		await user.keyboard("{Escape}");

		expect(actions.update).toHaveBeenCalledWith({ title: "Dig beds!" });
		expect(actions.update).toHaveBeenCalledWith({
			description: "Front and back. Soon.",
		});
		expect(actions.close).toHaveBeenCalledOnce();
	});

	it("closes on Escape and from its close button", async () => {
		const { actions, user } = renderDialog();

		await user.keyboard("{Escape}");
		await user.click(screen.getByRole("button", { name: "Close" }));

		expect(actions.close).toHaveBeenCalledTimes(2);
	});
});

describe("CardDialog's Copy link", () => {
	it("copies the address of the Card's page, without the Label filter, and confirms it", async () => {
		window.history.replaceState(null, "", "/boards/b1?card=dig&labels=l1");
		const { user } = renderOnBoard();

		await pick(user, "Copy link");

		expect(await navigator.clipboard.readText()).toBe(
			`${window.location.origin}/boards/b1/cards/GAR-7`,
		);
		expect(toast.success).toHaveBeenCalledWith("Link copied");
	});

	it("says so when the link can't be copied", async () => {
		const { user } = renderOnBoard();
		vi.spyOn(navigator.clipboard, "writeText").mockRejectedValueOnce(
			new Error("denied"),
		);

		await pick(user, "Copy link");

		expect(toast.error).toHaveBeenCalledWith(
			"Couldn't copy the link. Try again.",
		);
	});

	it("comes before Delete card in the ⋯ menu, which is destructive", async () => {
		const { user } = renderOnBoard();

		await user.click(screen.getByRole("button", { name: "Card actions" }));

		const items = screen.getAllByRole("menuitem");
		expect(items.map((item) => item.textContent)).toEqual([
			"Open full page",
			"Copy link",
			"Delete card",
		]);
		expect(items[2]).toHaveAttribute("data-variant", "destructive");
	});

	it("isn't offered for a Card without an identifier, like a Template's", async () => {
		const { user } = renderDialog();

		await user.click(screen.getByRole("button", { name: "Card actions" }));

		expect(
			screen.getAllByRole("menuitem").map((item) => item.textContent),
		).toEqual(["Delete card"]);
	});
});

describe("CardDialog's links to the Card's page", () => {
	const address = "/boards/b1/cards/GAR-7";
	const identifier = () => screen.getByRole("link", { name: "GAR-7" });

	type User = ReturnType<typeof userEvent.setup>;
	/** The two links, and how to find each: one is in the ⋯ menu. */
	const links: Array<[string, (user: User) => Promise<HTMLElement>]> = [
		["the identifier", async () => identifier()],
		[
			"Open full page",
			async (user) => {
				await user.click(screen.getByRole("button", { name: "Card actions" }));
				return screen.getByRole("menuitem", { name: "Open full page" });
			},
		],
	];

	it.each(links)("%s goes there, in place of the dialog", async (_, find) => {
		const { user, history } = renderOnBoard();
		const link = await find(user);
		expect(link).toHaveAttribute("href", address);

		await user.click(link);

		expect(history.location.pathname).toBe(address);
		// Replaced: Back goes to what was before the dialog.
		expect(history.length).toBe(2);
	});

	it.each(links)("%s saves what is still being typed", async (_, find) => {
		const { actions, user } = renderOnBoard();
		await user.type(screen.getByRole("textbox", { name: "Title" }), "!");

		// Without a blur, which would save it too.
		fireEvent.click(await find(user));

		expect(actions.update).toHaveBeenCalledExactlyOnceWith({
			title: "Dig beds!",
		});
	});

	it.each(links)(
		"%s stays on a description that is too long to save, and says so",
		async (_, find) => {
			const { actions, user, history } = renderOnBoard({
				description: "a".repeat(10_000),
			});
			await typeDescription(user, "b");

			await user.click(await find(user));

			expect(toast.error).toHaveBeenCalledWith(
				"The description is too long to save. Shorten it first.",
			);
			expect(history.location.pathname).toBe("/boards/b1");
			expect(screen.getByRole("dialog", { name: "Dig beds" })).toBeVisible();
			expect(screen.queryByRole("menu")).not.toBeInTheDocument();
			expect(actions.update).not.toHaveBeenCalled();
		},
	);

	it.each(links)(
		"%s leaves a Ctrl-click to the browser, also when the description is too long",
		async (_, find) => {
			toast.error.mockClear();
			const { user, history } = renderOnBoard({
				description: "a".repeat(10_001),
			});
			const link = await find(user);

			const click = createEvent.click(link, { ctrlKey: true });
			fireEvent(link, click);

			expect(click.defaultPrevented).toBe(false);
			expect(history.location.pathname).toBe("/boards/b1");
			expect(toast.error).not.toHaveBeenCalled();
			expect(screen.queryByRole("menu")).not.toBeInTheDocument();
		},
	);

	it("closes the ⋯ menu on a middle-click, which opens a new tab", async () => {
		const { user, history } = renderOnBoard();
		await user.click(screen.getByRole("button", { name: "Card actions" }));

		await user.pointer({
			keys: "[MouseMiddle]",
			target: screen.getByRole("menuitem", { name: "Open full page" }),
		});

		expect(screen.queryByRole("menu")).not.toBeInTheDocument();
		expect(history.location.pathname).toBe("/boards/b1");
	});

	it("aren't there for a Card without a page, as on a Template", async () => {
		const { user } = renderDialog();

		await user.click(screen.getByRole("button", { name: "Card actions" }));

		expect(screen.queryByRole("link", { hidden: true })).toBeNull();
		expect(
			screen.queryByRole("menuitem", { name: "Open full page" }),
		).toBeNull();
	});
});

describe("CardDialog's Labels", () => {
	const labels = [
		{ id: "bugs", name: "Bugs", color: "red" as const },
		{ id: "weeds", name: "Weeds", color: "green" as const },
	];

	function renderWithLabels(labelIds = ["weeds"]) {
		const labelActions = {
			add: vi.fn(async () => {}),
			remove: vi.fn(async () => {}),
			create: vi.fn(async () => {}),
			update: vi.fn(async () => {}),
			delete: vi.fn(async () => {}),
		};
		render(
			<CardDialog
				card={{ ...card, labelIds }}
				columns={columns}
				labels={labels}
				actions={actions()}
				labelActions={labelActions}
			/>,
		);
		return { labelActions, user: userEvent.setup() };
	}

	async function openLabels(user: ReturnType<typeof userEvent.setup>) {
		await user.click(screen.getByRole("button", { name: "Labels: Weeds" }));
		return screen.getByRole("dialog", { name: "Labels" });
	}

	it("names the button in the side panel after what it shows", () => {
		renderWithLabels(["weeds", "bugs"]);

		// In the Board's order.
		expect(
			within(detail("Labels")).getByRole("button", {
				name: "Labels: Bugs, Weeds",
			}),
		).toHaveTextContent("BugsWeeds");
	});

	it("offers to add Labels to a Card without any", async () => {
		const { labelActions, user } = renderWithLabels([]);

		await user.click(
			within(detail("Labels")).getByRole("button", { name: "Add labels" }),
		);
		await user.click(screen.getByRole("checkbox", { name: "Bugs" }));

		expect(labelActions.add).toHaveBeenCalledWith("bugs");
	});

	it("shows the Card's Labels, and ticks Labels in the Board's Labels dialog to add and remove them", async () => {
		const { labelActions, user } = renderWithLabels();

		expect(screen.getByRole("dialog")).toHaveTextContent("Weeds");
		const dialog = await openLabels(user);
		expect(
			within(dialog).getByRole("checkbox", { name: "Weeds" }),
		).toBeChecked();
		expect(
			within(dialog).getByRole("checkbox", { name: "Bugs" }),
		).not.toBeChecked();

		await user.click(within(dialog).getByRole("checkbox", { name: "Bugs" }));
		await user.click(within(dialog).getByRole("checkbox", { name: "Weeds" }));

		expect(labelActions.add).toHaveBeenCalledWith("bugs");
		expect(labelActions.remove).toHaveBeenCalledWith("weeds");
	});

	it("creates a Label in the colour picked, for the Card", async () => {
		const { labelActions, user } = renderWithLabels();

		const dialog = await openLabels(user);
		await user.click(
			within(dialog).getByRole("button", {
				name: /^Colour of the new label/,
			}),
		);
		await user.click(
			await screen.findByRole("menuitemradio", { name: "Purple" }),
		);
		await user.type(within(dialog).getByLabelText("New label"), " Slugs ");
		await user.click(within(dialog).getByRole("button", { name: "Add" }));

		expect(labelActions.create).toHaveBeenCalledWith("Slugs", "purple");
	});

	it("renames, recolours and deletes the Board's Labels there too", async () => {
		const { labelActions, user } = renderWithLabels();

		const dialog = await openLabels(user);
		await user.click(
			within(dialog).getByRole("button", { name: "Colour of Bugs: Red" }),
		);
		await user.click(
			await screen.findByRole("menuitemradio", { name: "Blue" }),
		);
		expect(labelActions.update).toHaveBeenCalledWith("bugs", { color: "blue" });

		await user.click(
			within(dialog).getByRole("button", { name: "Delete label Bugs" }),
		);
		await user.click(
			within(
				screen.getByRole("alertdialog", { name: "Delete the label “Bugs”?" }),
			).getByRole("button", { name: "Delete" }),
		);
		expect(labelActions.delete).toHaveBeenCalledWith("bugs");
	});

	it("stacks the Labels dialog over the Card dialog, and Escape closes only that", async () => {
		const { user } = renderWithLabels();
		const labelsButton = screen.getByRole("button", { name: "Labels: Weeds" });

		await openLabels(user);
		await user.keyboard("{Escape}");

		expect(
			screen.queryByRole("dialog", { name: "Labels" }),
		).not.toBeInTheDocument();
		expect(screen.getByRole("dialog", { name: "Dig beds" })).toBeVisible();
		await vi.waitFor(() => expect(labelsButton).toHaveFocus());
	});

	it("closes the Labels dialog with its close button, keeping the Card dialog open", async () => {
		const { user } = renderWithLabels();

		const dialog = await openLabels(user);
		await user.click(within(dialog).getByRole("button", { name: "Close" }));

		expect(
			screen.queryByRole("dialog", { name: "Labels" }),
		).not.toBeInTheDocument();
		expect(screen.getByRole("dialog", { name: "Dig beds" })).toBeVisible();
	});

	it("closes the Labels dialog on a click outside it, keeping the Card dialog open", async () => {
		const { user } = renderWithLabels();

		await openLabels(user);
		// The top overlay is the Labels dialog's, over the Card dialog.
		const overlays = document.querySelectorAll("[data-slot=dialog-overlay]");
		await user.click(overlays[overlays.length - 1] as HTMLElement);

		expect(
			screen.queryByRole("dialog", { name: "Labels" }),
		).not.toBeInTheDocument();
		expect(screen.getByRole("dialog", { name: "Dig beds" })).toBeVisible();
	});
});

describe("CardDialog when fresh data arrives", () => {
	function open() {
		const given = actions();
		const dialog = (now: Partial<typeof card>) => (
			<CardDialog
				card={{ ...card, ...now }}
				columns={columns}
				actions={given}
			/>
		);
		const { rerender } = render(dialog({}));
		return {
			actions: given,
			user: userEvent.setup(),
			arrives: (now: Partial<typeof card>) => rerender(dialog(now)),
		};
	}

	it("shows it in the boxes the User hasn't changed", async () => {
		const { arrives } = open();

		arrives({ title: "Dig three beds", description: "Back only." });

		expect(titleBox()).toHaveValue("Dig three beds");
		expect(await descriptionBox()).toHaveTextContent("Back only.");
	});

	it("keeps unsaved text, which wins when it is saved", async () => {
		const { actions, user, arrives } = open();
		await typeDescription(user, " Soon.");

		arrives({ title: "Dig three beds", description: "Back only." });
		expect(titleBox()).toHaveValue("Dig three beds");
		expect(await descriptionBox()).toHaveTextContent("Front and back. Soon.");
		await typeDescription(user, "!");
		await user.tab();

		expect(actions.update).toHaveBeenCalledExactlyOnceWith({
			description: "Front and back. Soon.!",
		});
	});

	it("keeps what is typed while an earlier save comes back", async () => {
		const { actions, user, arrives } = open();
		await user.type(titleBox(), "!{Enter}");
		await user.type(titleBox(), "?");

		arrives({ title: "Dig beds!" });

		expect(titleBox()).toHaveValue("Dig beds!?");
		await user.tab();
		expect(actions.update).toHaveBeenLastCalledWith({ title: "Dig beds!?" });
	});

	it("keeps an edit that goes back to the old text while the new one saves", async () => {
		const { actions, user, arrives } = open();
		let finish = () => {};
		vi.mocked(actions.update).mockReturnValueOnce(
			new Promise((resolve) => {
				finish = resolve;
			}),
		);
		await user.type(titleBox(), "!{Enter}");
		await user.type(titleBox(), "{Backspace}");

		arrives({ title: "Dig beds!" });
		await act(async () => finish());

		expect(titleBox()).toHaveValue("Dig beds");
		await user.tab();
		expect(actions.update).toHaveBeenLastCalledWith({ title: "Dig beds" });
	});

	it("doesn't save a text twice when an earlier one arrives while it saves", async () => {
		const { actions, user, arrives } = open();
		await user.type(titleBox(), "!{Enter}");
		vi.mocked(actions.update).mockReturnValueOnce(new Promise(() => {}));
		await user.type(titleBox(), "?{Enter}");

		arrives({ title: "Dig beds!" });
		expect(titleBox()).toHaveValue("Dig beds!?");
		await user.tab();

		expect(actions.update).toHaveBeenCalledTimes(2);
	});

	it("brings back the fresh title when the box was left blank", async () => {
		const { actions, user, arrives } = open();
		await user.clear(titleBox());

		arrives({ title: "Dig three beds" });
		await user.tab();

		expect(titleBox()).toHaveValue("Dig three beds");
		expect(actions.update).not.toHaveBeenCalled();
	});

	it("saves again after a failed save", async () => {
		const { actions, user } = open();
		vi.mocked(actions.update).mockRejectedValueOnce(new Error("down"));

		await user.type(titleBox(), "!{Enter}");
		await user.type(titleBox(), "{Enter}");

		expect(actions.update).toHaveBeenCalledTimes(2);
		expect(toast.error).toHaveBeenCalledWith(
			"Couldn't save the title. Try again.",
		);
	});
});

describe("CardDialog due date", () => {
	const due = "2030-12-24";

	function renderWithDueDate(dueOn: string | null, given = actions()) {
		const dialog = (dueOn: string | null) => (
			<CardDialog
				card={{ ...card, dueOn }}
				columns={columns}
				actions={given}
				dueDates
			/>
		);
		const { rerender } = render(dialog(dueOn));
		return {
			actions: given,
			user: userEvent.setup(),
			/** The Card as it comes back from the server. */
			refresh: (next: string | null) => rerender(dialog(next)),
		};
	}

	const dueButton = () =>
		within(detail("Due date")).getByRole("button", {
			name: /^(add due date|(over)?due:)/i,
		});
	const picker = () => screen.getByRole("dialog", { name: "Due date" });
	const day = (name: RegExp) => within(picker()).getByRole("button", { name });

	it("isn't offered without `dueDates`, as on a Template", () => {
		renderDialog();

		expect(
			screen.queryByRole("button", { name: /due/i }),
		).not.toBeInTheDocument();
		expect(screen.queryByText("Due date")).not.toBeInTheDocument();
	});

	it("saves a picked day at once and closes the calendar", async () => {
		const { actions, user } = renderWithDueDate(null);

		await user.click(screen.getByRole("button", { name: "Add due date" }));
		await user.click(day(/^Today/));

		expect(actions.update).toHaveBeenCalledOnce();
		expect(actions.update).toHaveBeenCalledWith({ dueOn: toDay(new Date()) });
		expect(
			screen.queryByRole("dialog", { name: "Due date" }),
		).not.toBeInTheDocument();
	});

	it("changes the day", async () => {
		const { actions, user } = renderWithDueDate(due);

		await user.click(dueButton());
		await user.click(day(/December 27th, 2030/));

		expect(actions.update).toHaveBeenCalledWith({ dueOn: "2030-12-27" });
	});

	it("closes only the calendar on Escape", async () => {
		const { actions, user } = renderWithDueDate(due);

		await user.click(dueButton());
		await user.keyboard("{Escape}");

		expect(actions.update).not.toHaveBeenCalled();
		expect(actions.close).not.toHaveBeenCalled();
	});

	it("clears the due date from under the calendar", async () => {
		const { actions, user } = renderWithDueDate(due);

		await user.click(dueButton());
		await user.click(
			within(picker()).getByRole("button", { name: "Clear due date" }),
		);

		expect(actions.update).toHaveBeenCalledWith({ dueOn: null });
		expect(
			screen.getByRole("button", { name: "Add due date" }),
		).toBeInTheDocument();
	});

	it("shows a toast and the old date again when the save fails", async () => {
		let fail = () => {};
		const { user } = renderWithDueDate(
			due,
			actions({
				update: () =>
					new Promise((_, reject) => {
						fail = () => reject(new Error("offline"));
					}),
			}),
		);

		await user.click(dueButton());
		await user.click(day(/December 27th, 2030/));
		expect(dueButton()).toHaveTextContent("27 Dec 2030");
		await act(async () => fail());

		expect(toast.error).toHaveBeenCalledWith(
			"Couldn't save the due date. Try again.",
		);
		expect(dueButton()).toHaveTextContent("24 Dec 2030");
	});

	it("saves quick changes one after another, so the last one wins", async () => {
		const finish: Array<() => void> = [];
		const update = vi.fn(
			() => new Promise<void>((resolve) => finish.push(resolve)),
		);
		const { user, refresh } = renderWithDueDate(due, actions({ update }));

		await user.click(dueButton());
		await user.click(day(/December 27th, 2030/));
		await user.click(dueButton());
		await user.click(day(/December 28th, 2030/));
		expect(update).toHaveBeenCalledOnce();

		refresh("2030-12-27");
		await act(async () => finish[0]?.());
		expect(update).toHaveBeenCalledTimes(2);
		expect(update).toHaveBeenLastCalledWith({
			dueOn: "2030-12-28",
		});
		expect(dueButton()).toHaveTextContent("28 Dec 2030");
	});

	describe("with a changed comment that isn't saved", () => {
		function open() {
			let changed = true;
			return renderOnBoard(
				{},
				{
					hasChanged: () => changed,
					drop: () => {
						changed = false;
					},
				},
			);
		}
		const question = () =>
			screen.findByRole("alertdialog", { name: "Leave without saving?" });
		const answer = async (
			user: ReturnType<typeof userEvent.setup>,
			name: string,
		) => user.click(within(await question()).getByRole("button", { name }));

		it.each([
			[
				"the X",
				(user: ReturnType<typeof userEvent.setup>) =>
					user.click(screen.getByRole("button", { name: "Close" })),
			],
			[
				"Escape",
				(user: ReturnType<typeof userEvent.setup>) => user.keyboard("{Escape}"),
			],
		])("asks before %s closes it", async (_, close) => {
			const { actions, user } = open();
			await close(user);
			expect(await question()).toHaveAccessibleDescription(
				"A comment you changed isn't saved. If you leave now, your changes are lost.",
			);
			await answer(user, "Stay");
			expect(actions.close).not.toHaveBeenCalled();

			await close(user);
			await answer(user, "Leave");
			expect(actions.close).toHaveBeenCalledOnce();
		});

		it("asks before a link opens the Card's page", async () => {
			const { user, history } = open();
			await pick(user, "Open full page");
			await answer(user, "Stay");
			expect(history.location.pathname).toBe("/boards/b1");

			await user.click(screen.getByRole("link", { name: "GAR-7" }));
			await answer(user, "Leave");
			await vi.waitFor(() =>
				expect(history.location.pathname).toBe("/boards/b1/cards/GAR-7"),
			);
			expect(history).toHaveLength(2);
		});
	});
});
