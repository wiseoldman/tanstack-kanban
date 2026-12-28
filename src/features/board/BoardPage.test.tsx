import {
	act,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { type ComponentProps, useState } from "react";
import { toast } from "sonner";
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	onTestFinished,
	vi,
} from "vitest";

import { descriptionBox } from "#/features/cards/description-testing";
import { toDay } from "#/features/cards/due-date";

import { type BoardActions, BoardNotFound, BoardPage } from "./BoardPage";

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

// jsdom has no matchMedia, which the board reads to tell a phone from a
// wider screen (Cards drag between Columns only on wider screens).
beforeEach(() => {
	vi.stubGlobal("innerWidth", 1280);
	vi.stubGlobal("matchMedia", (query: string) => ({
		matches: false,
		media: query,
		addEventListener: () => {},
		removeEventListener: () => {},
	}));
});
afterEach(() => {
	vi.unstubAllGlobals();
});

const board = { id: "garden", name: "Garden" };
const columns = [
	{ id: "todo", name: "To do" },
	{ id: "doing", name: "Doing" },
	{ id: "done", name: "Done" },
];

function actions(overrides: Partial<BoardActions> = {}): BoardActions {
	return {
		renameBoard: vi.fn(async () => {}),
		deleteBoard: vi.fn(async () => {}),
		addColumn: vi.fn(async () => {}),
		renameColumn: vi.fn(async () => {}),
		deleteColumn: vi.fn(async () => {}),
		moveColumn: vi.fn(),
		addCard: vi.fn(async () => {}),
		updateCard: vi.fn(async () => {}),
		moveCard: vi.fn(),
		deleteCard: vi.fn(async () => {}),
		createLabel: vi.fn(async () => "new-label"),
		updateLabel: vi.fn(async () => {}),
		deleteLabel: vi.fn(async () => {}),
		tickLabel: vi.fn(async () => {}),
		...overrides,
	};
}

const labels = [
	{ id: "urgent", name: "Urgent", color: "red" as const },
	{ id: "weeds", name: "Weeds", color: "green" as const },
];

const cards: Array<{
	id: string;
	columnId: string;
	title: string;
	description: string;
	labelIds: string[];
	dueOn?: string | null;
}> = [
	{
		id: "dig",
		columnId: "todo",
		title: "Dig beds",
		description: "",
		labelIds: [] as string[],
	},
	{
		id: "sow",
		columnId: "todo",
		title: "Sow peas",
		description: "",
		labelIds: [] as string[],
	},
	{
		id: "buy",
		columnId: "done",
		title: "Buy seeds",
		description: "Peas.",
		labelIds: [] as string[],
	},
];

function renderPage(
	given = actions(),
	shown = columns,
	{
		openCardId,
		labelFilter,
		cards: shownCards = cards,
	}: {
		openCardId?: string;
		labelFilter?: string[];
		cards?: typeof cards;
	} = {},
) {
	const onOpenCard = vi.fn();
	const onLabelFilterChange = vi.fn();
	const onMakeTemplate = vi.fn(async (_name: string) => {});
	render(
		<BoardPage
			board={board}
			columns={shown}
			cards={shownCards}
			labels={labels}
			actions={given}
			openCardId={openCardId}
			onOpenCard={onOpenCard}
			labelFilter={labelFilter}
			onLabelFilterChange={onLabelFilterChange}
			onMakeTemplate={onMakeTemplate}
		/>,
	);
	return {
		actions: given,
		onOpenCard,
		onLabelFilterChange,
		onMakeTemplate,
		user: userEvent.setup(),
	};
}

/** The accessible names of the header's buttons, in order. */
const headerButtons = () =>
	within(screen.getByRole("banner"))
		.getAllByRole("button")
		.map((b) => b.getAttribute("aria-label") ?? b.textContent);

/** A Board without Columns, until one is added. */
function EmptyBoard() {
	const [shown, setShown] = useState<typeof columns>([]);
	return (
		<BoardPage
			board={board}
			columns={shown}
			cards={[]}
			actions={actions({
				addColumn: async (name) => setShown([{ id: "new", name }]),
			})}
			onOpenCard={() => {}}
		/>
	);
}

/** Opens the header's actions menu and picks `item`. */
async function pickFromMenu(
	user: ReturnType<typeof userEvent.setup>,
	menu: string,
	item: string,
) {
	await user.click(screen.getByRole("button", { name: menu }));
	await user.click(await screen.findByRole("menuitem", { name: item }));
}

/**
 * The titles of the Cards shown in the named Column, also while a dialog
 * hides the board from assistive technology.
 */
const cardTitles = (column: string) =>
	within(screen.getByRole("list", { name: `Cards in ${column}`, hidden: true }))
		.queryAllByRole("button", { hidden: true })
		.map((b) => b.textContent);

const columnHeadings = () =>
	screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);

describe("BoardPage", () => {
	it("shows the Board's name and its Columns in order", () => {
		renderPage();

		expect(
			screen.getByRole("heading", { level: 1, name: "Garden" }),
		).toBeInTheDocument();
		expect(columnHeadings()).toEqual(["To do", "Doing", "Done"]);
	});

	it("says when the Board has no Columns yet", () => {
		renderPage(actions(), []);

		expect(screen.getByText("No columns yet.")).toBeInTheDocument();
	});

	it("renames the Board when its name is clicked", async () => {
		const { actions, user } = renderPage();

		await user.click(screen.getByRole("button", { name: "Garden" }));
		const input = screen.getByRole("textbox", { name: "Board name" });
		await user.clear(input);
		await user.type(input, " Allotment {Enter}");

		expect(actions.renameBoard).toHaveBeenCalledWith("Allotment");
		expect(
			screen.queryByRole("textbox", { name: "Board name" }),
		).not.toBeInTheDocument();
	});

	it("keeps the name when a rename is cancelled, left blank or unchanged", async () => {
		const { actions, user } = renderPage();

		await user.click(screen.getByRole("button", { name: "Garden" }));
		await user.type(
			screen.getByRole("textbox", { name: "Board name" }),
			"x{Escape}",
		);
		await user.click(screen.getByRole("button", { name: "Garden" }));
		await user.clear(screen.getByRole("textbox", { name: "Board name" }));
		await user.keyboard("{Enter}");
		await user.click(screen.getByRole("button", { name: "Garden" }));
		await user.keyboard("{Enter}");

		expect(actions.renameBoard).not.toHaveBeenCalled();
		expect(
			screen.getByRole("heading", { level: 1, name: "Garden" }),
		).toBeInTheDocument();
	});

	it("deletes the Board from the actions menu, only after confirming", async () => {
		const { actions, user } = renderPage();

		await pickFromMenu(user, "Board actions", "Delete board");
		const dialog = screen.getByRole("alertdialog", {
			name: "Delete this board?",
		});
		await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
		expect(actions.deleteBoard).not.toHaveBeenCalled();

		await pickFromMenu(user, "Board actions", "Delete board");
		await user.click(
			within(screen.getByRole("alertdialog")).getByRole("button", {
				name: "Delete",
			}),
		);
		expect(actions.deleteBoard).toHaveBeenCalledOnce();
	});

	it("shows a Card's due date after its Labels, and nothing on one without", () => {
		renderPage(actions(), columns, {
			cards: [
				{
					...cards[0],
					labelIds: ["urgent"],
					dueOn: "2030-12-24",
				},
				cards[1],
			],
		});

		expect(
			screen.getByRole("button", {
				name: /^Dig beds.*Urgent.*Due: ?24 Dec 2030$/,
			}),
		).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "Sow peas" }),
		).toBeInTheDocument();
	});

	it("saves a due date picked on an open Card", async () => {
		const { actions: given, user } = renderPage(actions(), columns, {
			openCardId: "sow",
		});

		await user.click(screen.getByRole("button", { name: "Add due date" }));
		await user.click(screen.getByRole("button", { name: /^Today/ }));

		expect(given.updateCard).toHaveBeenCalledWith("sow", {
			dueOn: toDay(new Date()),
		});
	});

	it("has a header with the name, then Filter and the actions menu, and no Add column", () => {
		renderPage();

		expect(headerButtons()).toEqual([
			"Garden",
			"Filter by label",
			"Board actions",
		]);
		expect(
			screen.queryByRole("button", { name: "Add column" }),
		).not.toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: "Delete board" }),
		).not.toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: "Labels" }),
		).not.toBeInTheDocument();
	});

	it("puts Add column first in the actions menu, then Labels, Make template and Delete board", async () => {
		const { user } = renderPage();

		await user.click(screen.getByRole("button", { name: "Board actions" }));
		const menu = await screen.findByRole("menu", { name: "Board actions" });
		expect(
			within(menu)
				.getAllByRole("menuitem")
				.map((item) => item.textContent),
		).toEqual(["Add column", "Labels", "Make template", "Delete board"]);
	});

	it("archives the Board from the actions menu, given onArchive, with no confirmation", async () => {
		const onArchive = vi.fn(async () => {});
		const user = userEvent.setup();
		render(
			<BoardPage
				board={board}
				columns={columns}
				cards={cards}
				labels={labels}
				actions={actions()}
				onOpenCard={() => {}}
				onMakeTemplate={async () => {}}
				onArchive={onArchive}
			/>,
		);

		await user.click(screen.getByRole("button", { name: "Board actions" }));
		const menu = await screen.findByRole("menu", { name: "Board actions" });
		expect(
			within(menu)
				.getAllByRole("menuitem")
				.map((item) => item.textContent),
		).toEqual([
			"Add column",
			"Labels",
			"Make template",
			"Archive board",
			"Delete board",
		]);
		await user.click(
			within(menu).getByRole("menuitem", { name: "Archive board" }),
		);

		expect(onArchive).toHaveBeenCalledOnce();
		expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
	});

	it("shows an Archived badge beside the name only when the Board is archived", () => {
		const { rerender } = render(
			<BoardPage
				board={board}
				columns={columns}
				cards={cards}
				actions={actions()}
				onOpenCard={() => {}}
			/>,
		);
		expect(screen.queryByText("Archived")).not.toBeInTheDocument();

		rerender(
			<BoardPage
				board={board}
				columns={columns}
				cards={cards}
				actions={actions()}
				onOpenCard={() => {}}
				archived
			/>,
		);
		const header = screen.getByRole("banner");
		expect(within(header).getByText("Archived")).toBeVisible();
		// Beside the heading, not part of its name.
		expect(
			screen.getByRole("heading", { level: 1, name: board.name }),
		).toBeInTheDocument();
	});

	it("unarchives the Board from the actions menu, given onUnarchive, with no confirmation", async () => {
		const onUnarchive = vi.fn(async () => {});
		const user = userEvent.setup();
		render(
			<BoardPage
				board={board}
				columns={columns}
				cards={cards}
				labels={labels}
				actions={actions()}
				onOpenCard={() => {}}
				onMakeTemplate={async () => {}}
				archived
				onUnarchive={onUnarchive}
			/>,
		);

		await user.click(screen.getByRole("button", { name: "Board actions" }));
		const menu = await screen.findByRole("menu", { name: "Board actions" });
		expect(
			within(menu)
				.getAllByRole("menuitem")
				.map((item) => item.textContent),
		).toEqual([
			"Add column",
			"Labels",
			"Make template",
			"Unarchive board",
			"Delete board",
		]);
		await user.click(
			within(menu).getByRole("menuitem", { name: "Unarchive board" }),
		);

		expect(onUnarchive).toHaveBeenCalledOnce();
		expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
	});

	it("edits the Board's key from the actions menu, given onEditKey", async () => {
		const onEditKey = vi.fn(async () => "saved" as const);
		const user = userEvent.setup();
		render(
			<BoardPage
				board={{ ...board, key: "GAR" }}
				columns={columns}
				cards={cards}
				labels={labels}
				actions={actions()}
				onOpenCard={() => {}}
				onMakeTemplate={async () => {}}
				onEditKey={onEditKey}
			/>,
		);

		await user.click(screen.getByRole("button", { name: "Board actions" }));
		const menu = await screen.findByRole("menu", { name: "Board actions" });
		expect(
			within(menu)
				.getAllByRole("menuitem")
				.map((item) => item.textContent),
		).toEqual([
			"Add column",
			"Labels",
			"Edit key",
			"Make template",
			"Delete board",
		]);
		await user.click(within(menu).getByRole("menuitem", { name: "Edit key" }));
		const dialog = screen.getByRole("dialog", { name: "Edit key" });
		const key = within(dialog).getByRole("textbox", { name: "Key" });
		expect(key).toHaveValue("GAR");
		await user.clear(key);
		await user.type(key, "yard{Enter}");

		expect(onEditKey).toHaveBeenCalledExactlyOnceWith("YARD");
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Board actions" })).toHaveFocus();
	});

	it("offers no Edit key without onEditKey, as on a Template", async () => {
		const { user } = renderPage();

		await user.click(screen.getByRole("button", { name: "Board actions" }));

		expect(
			await screen.findByRole("menu", { name: "Board actions" }),
		).toBeInTheDocument();
		expect(
			screen.queryByRole("menuitem", { name: "Edit key" }),
		).not.toBeInTheDocument();
	});

	it("says so when unarchiving fails", async () => {
		const user = userEvent.setup();
		render(
			<BoardPage
				board={board}
				columns={columns}
				cards={cards}
				actions={actions()}
				onOpenCard={() => {}}
				archived
				onUnarchive={async () => {
					throw new Error("offline");
				}}
			/>,
		);

		await user.click(screen.getByRole("button", { name: "Board actions" }));
		await user.click(
			await screen.findByRole("menuitem", { name: "Unarchive board" }),
		);

		expect(toast.error).toHaveBeenCalledWith(
			"Couldn't unarchive the board. Try again.",
		);
	});

	it("opens and works the menu by keyboard", async () => {
		const { actions, user } = renderPage();

		screen.getByRole("button", { name: "Board actions" }).focus();
		await user.keyboard("{Enter}");
		const menu = await screen.findByRole("menu", { name: "Board actions" });
		expect(
			within(menu).getByRole("menuitem", { name: "Add column" }),
		).toHaveFocus();
		await user.keyboard("{ArrowDown}{ArrowDown}{ArrowDown}{Enter}");
		await user.click(
			within(
				await screen.findByRole("alertdialog", { name: "Delete this board?" }),
			).getByRole("button", { name: "Delete" }),
		);

		expect(actions.deleteBoard).toHaveBeenCalledOnce();
	});

	it("opens the Board's Labels in a dialog from the menu, and focus goes back to the menu button", async () => {
		const { user } = renderPage();

		await pickFromMenu(user, "Board actions", "Labels");
		const dialog = await screen.findByRole("dialog", { name: "Labels" });
		expect(
			within(dialog)
				.getAllByRole("listitem")
				.map((item) => item.getAttribute("aria-label")),
		).toEqual(["Urgent", "Weeds"]);

		await user.keyboard("{Escape}");
		await waitFor(() =>
			expect(
				screen.queryByRole("dialog", { name: "Labels" }),
			).not.toBeInTheDocument(),
		);
		await waitFor(() =>
			expect(
				screen.getByRole("button", { name: "Board actions" }),
			).toHaveFocus(),
		);
	});

	it("adds, renames, recolours and deletes Labels in the Labels dialog", async () => {
		const { actions, user } = renderPage();

		await pickFromMenu(user, "Board actions", "Labels");
		const dialog = await screen.findByRole("dialog", { name: "Labels" });

		await user.type(within(dialog).getByLabelText("New label"), "Shade");
		await user.click(within(dialog).getByRole("button", { name: "Add" }));
		expect(actions.createLabel).toHaveBeenCalledWith("Shade", "teal");

		await user.click(within(dialog).getByRole("button", { name: "Weeds" }));
		const name = within(dialog).getByRole("textbox", { name: "Label name" });
		await user.clear(name);
		await user.type(name, "Pests{Enter}");
		expect(actions.updateLabel).toHaveBeenCalledWith("weeds", {
			name: "Pests",
		});

		await user.click(
			within(dialog).getByRole("button", { name: "Colour of Urgent: Red" }),
		);
		await user.click(
			await screen.findByRole("menuitemradio", { name: "Blue" }),
		);
		expect(actions.updateLabel).toHaveBeenCalledWith("urgent", {
			color: "blue",
		});

		await user.click(
			within(dialog).getByRole("button", { name: "Delete label Urgent" }),
		);
		await user.click(
			within(
				screen.getByRole("alertdialog", {
					name: "Delete the label “Urgent”?",
				}),
			).getByRole("button", { name: "Delete" }),
		);
		expect(actions.deleteLabel).toHaveBeenCalledWith("urgent");
	});

	it("makes a Template from the menu with the name asked for", async () => {
		const { onMakeTemplate, user } = renderPage();

		await pickFromMenu(user, "Board actions", "Make template");
		const dialog = await screen.findByRole("dialog", {
			name: "New template from Garden",
		});
		await user.type(
			within(dialog).getByLabelText("Template name"),
			" Weekly {Enter}",
		);

		expect(onMakeTemplate).toHaveBeenCalledExactlyOnceWith("Weekly");
		await waitFor(() => expect(dialog).not.toBeInTheDocument());
	});

	it("adds a Column from the menu, and focus goes back to the menu button", async () => {
		const { actions, user } = renderPage();

		await pickFromMenu(user, "Board actions", "Add column");
		const dialog = await screen.findByRole("dialog", { name: "Add column" });
		await user.type(within(dialog).getByLabelText("Name"), "Review{Enter}");

		expect(actions.addColumn).toHaveBeenCalledExactlyOnceWith("Review");
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
		await waitFor(() =>
			expect(
				screen.getByRole("button", { name: "Board actions" }),
			).toHaveFocus(),
		);
	});

	it("leaves another dialog open when a Column whose dialog was closed is saved", async () => {
		let save = () => {};
		const { user } = renderPage(
			actions({
				addColumn: () =>
					new Promise<void>((resolve) => {
						save = resolve;
					}),
			}),
		);
		await pickFromMenu(user, "Board actions", "Add column");
		await user.type(screen.getByLabelText("Name"), "Review{Enter}");
		await user.keyboard("{Escape}");
		await pickFromMenu(user, "Board actions", "Labels");

		await act(async () => save());

		expect(screen.getByRole("dialog", { name: "Labels" })).toBeInTheDocument();
	});

	it("has an Add column button under “No columns yet.”, which takes focus back", async () => {
		const { user } = renderPage(actions(), []);

		const add = screen.getByRole("button", { name: "Add column" });
		expect(screen.getByText("No columns yet.").parentElement).toContainElement(
			add,
		);
		expect(screen.getByRole("banner")).not.toContainElement(add);
		await user.click(add);
		expect(
			screen.getByRole("dialog", { name: "Add column" }),
		).toBeInTheDocument();
		await user.keyboard("{Escape}");
		await waitFor(() => expect(add).toHaveFocus());

		// From the menu, focus goes back to the menu button all the same.
		await pickFromMenu(user, "Board actions", "Add column");
		await user.keyboard("{Escape}");
		await waitFor(() =>
			expect(
				screen.getByRole("button", { name: "Board actions" }),
			).toHaveFocus(),
		);
	});

	it("sends focus to the menu button once the first Column has replaced the empty Board's Add column", async () => {
		const user = userEvent.setup();
		render(<EmptyBoard />);

		await user.click(screen.getByRole("button", { name: "Add column" }));
		await user.type(screen.getByLabelText("Name"), "To do{Enter}");

		expect(columnHeadings()).toEqual(["To do"]);
		expect(
			screen.queryByRole("button", { name: "Add column" }),
		).not.toBeInTheDocument();
		await waitFor(() =>
			expect(
				screen.getByRole("button", { name: "Board actions" }),
			).toHaveFocus(),
		);
	});

	it("renames a Column when its name is clicked", async () => {
		const { actions, user } = renderPage();

		await user.click(screen.getByRole("button", { name: "Doing" }));
		const input = screen.getByRole("textbox", { name: "Column name" });
		await user.clear(input);
		await user.type(input, "In progress{Enter}");

		expect(actions.renameColumn).toHaveBeenCalledWith("doing", "In progress");
	});

	it("deletes a Column only after confirming", async () => {
		const { actions, user } = renderPage();

		await user.click(
			screen.getByRole("button", { name: "Delete column Doing" }),
		);
		const dialog = screen.getByRole("alertdialog", {
			name: "Delete the column “Doing”?",
		});
		await user.click(within(dialog).getByRole("button", { name: "Delete" }));

		expect(actions.deleteColumn).toHaveBeenCalledWith("doing");
	});

	it("gives each Column a button to move it with the keyboard", () => {
		renderPage();

		expect(
			screen.getByRole("button", { name: "Move column Doing" }),
		).toBeInTheDocument();
	});
});

describe("BoardPage's Column dragging", () => {
	/** Presses the mouse on `target` and moves it past a click's few pixels. */
	function dragFrom(target: Element, press: MouseEventInit = {}) {
		fireEvent.mouseDown(target, { clientX: 100, clientY: 100, ...press });
		fireEvent.mouseMove(document, { clientX: 140, clientY: 100 });
	}

	/** What is being dragged, as a screen reader hears it. */
	const dragged = () =>
		screen
			.getAllByRole("status")
			.map((status) => status.textContent)
			.join("");

	const column = (name: string) => screen.getByRole("listitem", { name });

	// Ends the drag. dnd-kit keeps clicks from reaching the page for 50ms
	// after one, which would swallow the next test's.
	afterEach(async () => {
		fireEvent.mouseUp(document);
		await act(() => new Promise((passed) => setTimeout(passed, 60)));
	});

	it.each([
		["the Column's own space", () => column("Doing")],
		["its name", () => screen.getByRole("button", { name: "Doing" })],
		[
			"Add card",
			() => within(column("Doing")).getByRole("button", { name: "Add card" }),
		],
		[
			"Delete column",
			() => screen.getByRole("button", { name: "Delete column Doing" }),
		],
	])("moves the Column from %s", async (_, target) => {
		renderPage();

		dragFrom(target());

		await waitFor(() => expect(dragged()).toMatch(/column Doing/i));
	});

	it("moves the Column by touch, on press and hold only", async () => {
		renderPage();
		const name = screen.getByRole("button", { name: "Doing" });
		const at = { touches: [{ clientX: 100, clientY: 100 }] };

		// Let go before the hold is up: a tap.
		fireEvent.touchStart(name, at);
		fireEvent.touchEnd(name);
		await act(() => new Promise((passed) => setTimeout(passed, 300)));
		expect(dragged()).toBe("");

		fireEvent.touchStart(name, at);
		await waitFor(() => expect(dragged()).toMatch(/column Doing/i));
		fireEvent.touchEnd(name);
	});

	it("moves the Card, not its Column, from a Card", async () => {
		renderPage();

		dragFrom(screen.getByRole("button", { name: "Dig beds" }));

		await waitFor(() => expect(dragged()).toMatch(/card Dig beds/i));
		expect(dragged()).not.toMatch(/^(Picked up )?column/i);
	});

	/** Waits long enough for a drag to have started, and expects none. */
	async function expectNoDrag() {
		await act(() => new Promise((passed) => setTimeout(passed, 50)));
		expect(dragged()).toBe("");
	}

	it("leaves the rename box to select text", async () => {
		const { user } = renderPage();
		await user.click(screen.getByRole("button", { name: "Doing" }));

		dragFrom(screen.getByRole("textbox", { name: "Column name" }));

		await expectNoDrag();
	});

	it("moves nothing from inside the Delete column dialog", async () => {
		const { user } = renderPage();
		await user.click(
			screen.getByRole("button", { name: "Delete column Doing" }),
		);

		dragFrom(screen.getByRole("alertdialog"));

		await expectNoDrag();
	});

	it("moves nothing with the middle mouse button", async () => {
		renderPage();

		dragFrom(column("Doing"), { button: 1 });

		await expectNoDrag();
	});

	it("leaves the Column's scrollbar to scroll, and moves it from beside", async () => {
		renderPage();
		const scroller = column("To do").querySelector<HTMLElement>(
			'[data-slot="column-cards"]',
		);
		if (!scroller) throw new Error("no Cards area");
		// jsdom has no layout or Tailwind: 200px wide, the last 15 a scrollbar.
		scroller.style.overflowY = "auto";
		Object.defineProperties(scroller, {
			offsetWidth: { value: 200 },
			clientWidth: { value: 185 },
		});

		dragFrom(scroller, { clientX: 190 });
		await expectNoDrag();
		fireEvent.mouseUp(document);

		dragFrom(scroller, { clientX: 100 });
		await waitFor(() => expect(dragged()).toMatch(/column To do/i));
	});
});

describe("BoardPage Cards", () => {
	it("shows each Column's Cards in order", () => {
		renderPage();

		expect(cardTitles("To do")).toEqual(["Dig beds", "Sow peas"]);
		expect(cardTitles("Doing")).toEqual([]);
		expect(cardTitles("Done")).toEqual(["Buy seeds"]);
	});

	it("Add card opens the New card dialog on its Column, which adds the Card", async () => {
		const { actions, user } = renderPage();

		const doing = screen.getByRole("listitem", { name: "Doing" });
		await user.click(within(doing).getByRole("button", { name: "Add card" }));
		const dialog = screen.getByRole("dialog", { name: "New card" });
		expect(
			within(dialog).getByRole("button", { name: "Column: Doing" }),
		).toBeVisible();
		await user.type(
			within(dialog).getByRole("textbox", { name: "Title" }),
			" Weed {Enter}",
		);

		expect(actions.addCard).toHaveBeenCalledWith({
			columnId: "doing",
			title: "Weed",
			description: "",
			labelIds: [],
		});
		expect(
			screen.queryByRole("dialog", { name: "New card" }),
		).not.toBeInTheDocument();
	});

	it("opens a Card when it is clicked", async () => {
		const { onOpenCard, user } = renderPage();

		await user.click(screen.getByRole("button", { name: "Sow peas" }));

		expect(onOpenCard).toHaveBeenCalledWith("sow");
	});

	it("shows the open Card in a dialog, and closes it", async () => {
		const { onOpenCard, user } = renderPage(actions(), columns, {
			openCardId: "buy",
		});

		const dialog = screen.getByRole("dialog", { name: "Buy seeds" });
		expect(await descriptionBox()).toHaveTextContent("Peas.");
		await user.click(within(dialog).getByRole("button", { name: "Close" }));

		expect(onOpenCard).toHaveBeenCalledWith(null);
	});

	it("ignores an open Card id that isn't on the Board", () => {
		renderPage(actions(), columns, { openCardId: "missing" });

		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
	});

	it("saves edits made in the dialog", async () => {
		const given = actions();
		const { user } = renderPage(given, columns, {
			openCardId: "dig",
		});

		const title = screen.getByRole("textbox", { name: "Title" });
		await user.clear(title);
		await user.type(title, "Dig deep{Enter}");

		expect(given.updateCard).toHaveBeenCalledWith("dig", {
			title: "Dig deep",
		});
	});

	it("moves the open Card to the bottom of the Column picked in its side panel", async () => {
		const given = actions();
		const { user } = renderPage(given, columns, { openCardId: "dig" });

		await user.click(screen.getByRole("button", { name: "Column: To do" }));
		await user.click(screen.getByRole("menuitemradio", { name: "Done" }));

		expect(given.moveCard).toHaveBeenCalledWith("dig", "done", 1);
	});

	it("deletes the open Card after confirming, and closes the dialog", async () => {
		const given = actions();
		const { onOpenCard, user } = renderPage(given, columns, {
			openCardId: "dig",
		});

		await pickFromMenu(user, "Card actions", "Delete card");
		await user.click(
			within(screen.getByRole("alertdialog")).getByRole("button", {
				name: "Delete",
			}),
		);

		expect(given.deleteCard).toHaveBeenCalledWith("dig");
		expect(onOpenCard).toHaveBeenCalledWith(null);
	});

	it("gives each Column a list of its Cards to drag", () => {
		renderPage();

		// dnd-kit marks a sortable Card with its instructions for the keyboard.
		expect(screen.getByRole("button", { name: "Dig beds" })).toHaveAttribute(
			"aria-roledescription",
			"sortable",
		);
	});
});

describe("BoardPage's scrolling Columns", () => {
	/** Records each Column scroller that scrolls, by its Column's name. */
	function watchScrolls() {
		const scrolled: Array<{ column: string | null; top: unknown }> = [];
		const original = Element.prototype.scrollTo;
		Element.prototype.scrollTo = function (
			this: Element,
			options?: ScrollToOptions | number,
		) {
			scrolled.push({
				column: this.closest("li")?.getAttribute("aria-label") ?? null,
				top: typeof options === "object" ? options.top : options,
			});
		} as typeof Element.prototype.scrollTo;
		onTestFinished(() => {
			Element.prototype.scrollTo = original;
		});
		return scrolled;
	}

	function renderBoard(shownColumns = columns, shownCards = cards) {
		const props = {
			board,
			labels,
			actions: actions(),
			onOpenCard: vi.fn(),
		};
		const view = render(
			<BoardPage {...props} columns={shownColumns} cards={shownCards} />,
		);
		return {
			rerender: (nextColumns: typeof columns, nextCards: typeof cards) =>
				view.rerender(
					<BoardPage {...props} columns={nextColumns} cards={nextCards} />,
				),
		};
	}

	const added = {
		id: "weed",
		columnId: "todo",
		title: "Weed",
		description: "",
		labelIds: [] as string[],
	};

	it("scrolls a Column to its end when a Card is added to it", () => {
		const scrolled = watchScrolls();
		const { rerender } = renderBoard();
		expect(scrolled).toEqual([]);

		rerender(columns, [...cards.slice(0, 2), added, ...cards.slice(2)]);

		expect(scrolled.map((s) => s.column)).toEqual(["To do"]);
		const scroller = screen
			.getByRole("listitem", { name: "To do" })
			.querySelector('[data-slot="column-cards"]');
		expect(scrolled[0]?.top).toBe(scroller?.scrollHeight);
	});

	it("doesn't scroll for a Card moved from another Column", () => {
		const scrolled = watchScrolls();
		const { rerender } = renderBoard();

		rerender(
			columns,
			cards.map((card) =>
				card.id === "buy" ? { ...card, columnId: "todo" } : card,
			),
		);

		expect(scrolled).toEqual([]);
	});

	it("doesn't scroll when another Board's Columns and Cards come in", () => {
		const scrolled = watchScrolls();
		const { rerender } = renderBoard();

		rerender(
			[{ id: "other", name: "Other" }],
			[{ ...added, columnId: "other" }],
		);

		expect(scrolled).toEqual([]);
	});
});

describe("BoardPage for a Template", () => {
	function renderTemplate(
		given = actions(),
		{
			labelFilter,
			openCardId,
		}: { labelFilter?: string[]; openCardId?: string } = {},
	) {
		const onUseTemplate = vi.fn(async (_name: string) => {});
		// Dig beds carries Weeds, Buy seeds carries Urgent.
		const labelled = cards.map((card) => ({
			...card,
			labelIds:
				card.id === "dig" ? ["weeds"] : card.id === "buy" ? ["urgent"] : [],
		}));
		render(
			<BoardPage
				kind="template"
				board={{ name: "Sprint" }}
				columns={columns}
				cards={labelled}
				labels={labels}
				actions={given}
				labelFilter={labelFilter}
				openCardId={openCardId}
				onUseTemplate={onUseTemplate}
				onOpenCard={() => {}}
			/>,
		);
		return { actions: given, onUseTemplate, user: userEvent.setup() };
	}

	it("offers no due date, on a new Card or an open one", async () => {
		const { user } = renderTemplate();
		const dueDate = () => screen.queryByRole("button", { name: /due date/i });

		await user.click(screen.getAllByRole("button", { name: "Add card" })[0]);
		expect(screen.getByRole("dialog", { name: "New card" })).toBeVisible();
		expect(dueDate()).not.toBeInTheDocument();
		await user.keyboard("{Escape}");

		renderTemplate(actions(), { openCardId: "dig" });
		expect(screen.getByRole("dialog", { name: "Dig beds" })).toBeVisible();
		expect(dueDate()).not.toBeInTheDocument();
	});

	it("has a header with its name, then the actions menu", () => {
		renderTemplate();

		expect(headerButtons()).toEqual(["Sprint", "Template actions"]);
	});

	it("puts Add column, Labels, Use template and Delete template in the actions menu, with a separator before Delete", async () => {
		const { user } = renderTemplate();

		await user.click(screen.getByRole("button", { name: "Template actions" }));
		const menu = await screen.findByRole("menu", { name: "Template actions" });
		expect(
			within(menu)
				.getAllByRole("menuitem")
				.map((item) => item.textContent),
		).toEqual(["Add column", "Labels", "Use template", "Delete template"]);
		const separator = within(menu).getByRole("separator");
		expect(
			separator.compareDocumentPosition(
				within(menu).getByRole("menuitem", { name: "Delete template" }),
			) & Node.DOCUMENT_POSITION_FOLLOWING,
		).toBeTruthy();
		expect(
			separator.compareDocumentPosition(
				within(menu).getByRole("menuitem", { name: "Use template" }),
			) & Node.DOCUMENT_POSITION_PRECEDING,
		).toBeTruthy();
	});

	it("opens the Template's Labels in a dialog from the menu, and focus goes back to the menu button", async () => {
		const { user } = renderTemplate();

		await pickFromMenu(user, "Template actions", "Labels");
		const dialog = await screen.findByRole("dialog", { name: "Labels" });
		expect(within(dialog).getAllByRole("listitem")).toHaveLength(2);

		await user.keyboard("{Escape}");
		await waitFor(() =>
			expect(
				screen.getByRole("button", { name: "Template actions" }),
			).toHaveFocus(),
		);
	});

	it("makes a Board from the menu with the name asked for, and focus goes back to the menu button on Escape", async () => {
		const { onUseTemplate, user } = renderTemplate();

		await pickFromMenu(user, "Template actions", "Use template");
		let dialog = await screen.findByRole("dialog", {
			name: "New board from Sprint",
		});
		await user.keyboard("{Escape}");
		await waitFor(() =>
			expect(
				screen.getByRole("button", { name: "Template actions" }),
			).toHaveFocus(),
		);

		await pickFromMenu(user, "Template actions", "Use template");
		dialog = await screen.findByRole("dialog", {
			name: "New board from Sprint",
		});
		await user.type(within(dialog).getByLabelText("Board name"), " Week 1 ");
		await user.click(
			within(dialog).getByRole("button", { name: "Create board" }),
		);

		expect(onUseTemplate).toHaveBeenCalledExactlyOnceWith("Week 1");
	});

	it("renames the Template when its name is clicked", async () => {
		const { actions, user } = renderTemplate();

		await user.click(screen.getByRole("button", { name: "Sprint" }));
		const input = screen.getByRole("textbox", { name: "Template name" });
		await user.clear(input);
		await user.type(input, "Weekly{Enter}");

		expect(actions.renameBoard).toHaveBeenCalledExactlyOnceWith("Weekly");
	});

	it("deletes the Template from the menu only after confirming, saying Boards made from it stay", async () => {
		const { actions, user } = renderTemplate();

		await pickFromMenu(user, "Template actions", "Delete template");
		const dialog = await screen.findByRole("alertdialog", {
			name: "Delete this template?",
		});
		expect(dialog).toHaveTextContent("Boards made from it stay as they are");
		await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
		expect(actions.deleteBoard).not.toHaveBeenCalled();
		await waitFor(() =>
			expect(
				screen.getByRole("button", { name: "Template actions" }),
			).toHaveFocus(),
		);

		await pickFromMenu(user, "Template actions", "Delete template");
		await user.click(
			within(
				await screen.findByRole("alertdialog", {
					name: "Delete this template?",
				}),
			).getByRole("button", { name: "Delete" }),
		);
		expect(actions.deleteBoard).toHaveBeenCalledOnce();
	});

	it("has no Label filter, and a chosen filter hides no Cards", () => {
		renderTemplate(actions(), { labelFilter: ["urgent"] });

		expect(
			screen.queryByRole("button", { name: /Filter by label/ }),
		).not.toBeInTheDocument();
		expect(cardTitles("To do")).toHaveLength(2);
		expect(cardTitles("Done")).toHaveLength(1);
	});
});

describe("BoardNotFound", () => {
	it("says the Board was not found", () => {
		render(<BoardNotFound />);

		expect(
			screen.getByRole("heading", { level: 1, name: "Board not found" }),
		).toBeInTheDocument();
	});
});

describe("BoardPage's Label filter", () => {
	// Dig beds carries Weeds, Buy seeds carries Urgent.
	const labelled = cards.map((card) => ({
		...card,
		labelIds:
			card.id === "dig" ? ["weeds"] : card.id === "buy" ? ["urgent"] : [],
	}));
	it("shows each Card's Labels as chips", () => {
		renderPage(actions(), columns, { cards: labelled });

		expect(cardTitles("To do")).toEqual(["Dig bedsWeeds", "Sow peas"]);
		expect(cardTitles("Done")).toEqual(["Buy seedsUrgent"]);
	});

	it("shows only the Cards carrying any chosen Label, ignoring unknown ids", () => {
		renderPage(actions(), columns, {
			labelFilter: ["gone", "weeds"],
			cards: labelled,
		});

		expect(cardTitles("To do")).toEqual(["Dig bedsWeeds"]);
		expect(cardTitles("Done")).toEqual([]);
		expect(
			screen.getByRole("button", { name: "Filter by label" }),
		).toHaveTextContent("Filter (1)");
	});

	it("shows every Card when only unknown ids are chosen", () => {
		renderPage(actions(), columns, {
			labelFilter: ["gone"],
			cards: labelled,
		});

		expect(cardTitles("To do")).toEqual(["Dig bedsWeeds", "Sow peas"]);
		expect(
			screen.queryByRole("button", { name: "Clear filter" }),
		).not.toBeInTheDocument();
	});

	it("clears the filter", async () => {
		const { onLabelFilterChange, user } = renderPage(actions(), columns, {
			labelFilter: ["weeds"],
		});

		await user.click(screen.getByRole("button", { name: "Clear filter" }));

		expect(onLabelFilterChange).toHaveBeenCalledOnce();
		const [update] = onLabelFilterChange.mock.calls[0];
		expect(update(["weeds"])).toEqual([]);
	});
});

describe("BoardPage's Card counts", () => {
	/** The count in a Column's header, as assistive technology reads it. */
	const countIn = (column: string) =>
		within(
			screen.getByRole("listitem", { name: column, hidden: true }),
		).getByText(/^\d+ cards?$/).textContent;
	const tabCount = (column: string) =>
		screen.getByRole("tab", { name: column, hidden: true });

	it("shows each Column's number of Cards next to its name, 0 included", () => {
		renderPage();

		expect(countIn("To do")).toBe("2 cards");
		expect(countIn("Doing")).toBe("0 cards");
		expect(countIn("Done")).toBe("1 card");
	});

	it("describes each Column tab with its number of Cards", () => {
		renderPage();

		expect(tabCount("To do")).toHaveAccessibleDescription("2 cards");
		expect(tabCount("Doing")).toHaveAccessibleDescription("0 cards");
		expect(tabCount("Done")).toHaveAccessibleDescription("1 card");
	});

	it("counts all of a Column's Cards while a Label filter hides some", () => {
		const labelled = cards.map((card) => ({
			...card,
			labelIds: card.id === "dig" ? ["weeds"] : [],
		}));
		renderPage(actions(), columns, { labelFilter: ["weeds"], cards: labelled });

		expect(cardTitles("To do")).toEqual(["Dig bedsWeeds"]);
		expect(countIn("To do")).toBe("2 cards");
		expect(countIn("Done")).toBe("1 card");
		expect(tabCount("Done")).toHaveAccessibleDescription("1 card");
	});
});

// The tabs are for phones; wider screens hide them with CSS, which jsdom
// doesn't apply, so they are always there in these tests.
describe("BoardPage's Column tabs", () => {
	it("has a tab per Column, in order, the first selected", () => {
		renderPage();

		const tabs = within(
			screen.getByRole("tablist", { name: "Jump to column" }),
		).getAllByRole("tab");
		expect(tabs).toEqual(
			["To do", "Doing", "Done"].map((name) =>
				screen.getByRole("tab", { name }),
			),
		);
		expect(tabs[0]).toHaveAttribute("aria-selected", "true");
	});

	it("has no tabs when the Board has no Columns", () => {
		renderPage(actions(), []);

		expect(
			screen.queryByRole("tablist", { name: "Jump to column" }),
		).not.toBeInTheDocument();
	});

	it("scrolls a Column into view when its tab is picked, and selects the tab", async () => {
		const scrolled = stubScrollIntoView();
		const { user } = renderPage();

		const done = screen.getByRole("tab", { name: "Done" });
		await user.click(done);

		expect(scrolled).toEqual(["Done"]);
		expect(done).toHaveAttribute("aria-selected", "true");
		expect(done).toHaveAttribute(
			"aria-controls",
			screen.getByRole("listitem", { name: "Done" }).id,
		);
	});

	it("selects the tab of the Column scrolled into view", () => {
		renderPage();
		const scrollTo = layOutColumns();

		scrollTo(320);
		expect(selectedTab()).toHaveAccessibleName("Doing");

		scrollTo(500);
		expect(selectedTab()).toHaveAccessibleName("Done");
	});

	it("keeps a picked tab selected while the list scrolls past other Columns to it", async () => {
		stubScrollIntoView();
		const { user } = renderPage();
		const scrollTo = layOutColumns();

		await user.click(screen.getByRole("tab", { name: "Done" }));
		scrollTo(320);
		expect(selectedTab()).toHaveAccessibleName("Done");
		scrollTo(500);
		expect(selectedTab()).toHaveAccessibleName("Done");

		// Once there, the tabs follow the User's swipes again.
		scrollTo(320);
		expect(selectedTab()).toHaveAccessibleName("Doing");
	});

	it("follows the User's swipe again when they take over before a picked Column is reached", async () => {
		stubScrollIntoView();
		const { user } = renderPage();
		const scrollTo = layOutColumns();

		await user.click(screen.getByRole("tab", { name: "Done" }));
		fireEvent.touchStart(screen.getByRole("list", { name: "Columns" }));
		scrollTo(320);

		expect(selectedTab()).toHaveAccessibleName("Doing");
	});
});

/** The selected Column tab. */
const selectedTab = () =>
	within(screen.getByRole("tablist", { name: "Jump to column" }))
		.getAllByRole("tab")
		.find((tab) => tab.getAttribute("aria-selected") === "true");

/**
 * jsdom has no scrollIntoView: stand one in for the test, noting the names
 * of the Columns it is called on.
 */
function stubScrollIntoView() {
	const scrolled: string[] = [];
	Element.prototype.scrollIntoView = function (this: Element) {
		scrolled.push(this.getAttribute("aria-label") ?? "");
	};
	onTestFinished(() => {
		delete (Element.prototype as Partial<Element>).scrollIntoView;
	});
	return scrolled;
}

/**
 * jsdom lays nothing out: place the three Columns 300px wide with 16px gaps
 * in a list that scrolls at most 500px. Returns a function that scrolls the
 * list to a `scrollLeft`.
 */
function layOutColumns() {
	const list = screen.getByRole("list", { name: "Columns" });
	const lefts = [0, 316, 632];
	[...list.children].forEach((column, index) => {
		vi.spyOn(column, "getBoundingClientRect").mockImplementation(
			() => ({ left: lefts[index] - list.scrollLeft }) as DOMRect,
		);
	});
	Object.defineProperty(list, "scrollWidth", { value: 932 });
	Object.defineProperty(list, "clientWidth", { value: 432 });
	return (scrollLeft: number) => {
		list.scrollLeft = scrollLeft;
		fireEvent.scroll(list);
	};
}

describe("BoardPage's views", () => {
	const due = cards.map((card) => ({
		...card,
		labelIds: card.id === "dig" ? ["weeds"] : [],
		dueOn: card.id === "buy" ? null : "2026-12-24",
	}));
	const page = {
		board,
		columns,
		cards: due,
		labels,
		actions: actions(),
		onOpenCard: () => {},
		month: "2026-12",
	};
	const calendar = () => screen.queryByRole("region", { name: "Calendar" });
	const viewTab = (name: string) =>
		within(screen.getByRole("tablist", { name: "View" })).getByRole("tab", {
			name,
		});

	it("shows the Columns first, and asks for the calendar when it is picked", async () => {
		const onViewChange = vi.fn();
		render(<BoardPage {...page} onViewChange={onViewChange} />);

		expect(viewTab("Board")).toHaveAttribute("aria-selected", "true");
		expect(cardTitles("To do")).toHaveLength(2);
		expect(calendar()).not.toBeInTheDocument();

		await userEvent.click(viewTab("Calendar"));
		expect(onViewChange).toHaveBeenLastCalledWith("calendar");
	});

	it("shows the calendar instead of the Columns, with no Add column in the menu", async () => {
		const user = userEvent.setup();
		render(<BoardPage {...page} view="calendar" />);

		expect(viewTab("Calendar")).toHaveAttribute("aria-selected", "true");
		expect(screen.getByRole("tabpanel", { name: "Calendar" })).toContainElement(
			calendar(),
		);
		expect(columnHeadings()).toEqual(["December 2026"]);
		expect(headerButtons()).toEqual([
			"Garden",
			"Filter by label",
			"Board actions",
		]);
		await user.click(screen.getByRole("button", { name: "Board actions" }));
		expect(
			(await screen.findAllByRole("menuitem")).map((item) => item.textContent),
		).toEqual(["Labels", "Delete board"]);
	});

	it("has no Add column in the calendar of a Board without Columns", () => {
		render(<BoardPage {...page} columns={[]} cards={[]} view="calendar" />);

		expect(
			screen.queryByRole("button", { name: "Add column" }),
		).not.toBeInTheDocument();
	});

	it("puts only the Cards the Label filter leaves in the calendar", () => {
		render(<BoardPage {...page} view="calendar" labelFilter={["weeds"]} />);

		const days = within(screen.getByRole("list", { name: "Days" }));
		expect(days.getByText("Dig beds")).toBeInTheDocument();
		expect(days.queryByText("Sow peas")).not.toBeInTheDocument();
	});

	it("has both views on an archived Board too", () => {
		render(<BoardPage {...page} archived view="calendar" />);

		expect(viewTab("Board")).toBeInTheDocument();
		expect(calendar()).toBeInTheDocument();
	});

	it("has no calendar on a Template, whatever the view", async () => {
		const user = userEvent.setup();
		render(<BoardPage {...page} kind="template" view="calendar" />);

		expect(
			screen.queryByRole("tablist", { name: "View" }),
		).not.toBeInTheDocument();
		expect(calendar()).not.toBeInTheDocument();
		expect(cardTitles("To do")).toHaveLength(2);
		await user.click(screen.getByRole("button", { name: "Template actions" }));
		expect(
			await screen.findByRole("menuitem", { name: "Add column" }),
		).toBeInTheDocument();
	});
});

/** A page that keeps its own Cards and open Card, as the route does. */
function LivePage({
	cards: initial = cards,
	openCardId = null,
	saving = Promise.resolve(),
	...props
}: Omit<Partial<ComponentProps<typeof BoardPage>>, "cards" | "openCardId"> & {
	cards?: typeof cards;
	openCardId?: string | null;
	/** A changed Card shows only once this resolves. */
	saving?: Promise<void>;
}) {
	const [shown, setShown] = useState(initial);
	const [open, setOpen] = useState<string | null>(openCardId);
	return (
		<BoardPage
			board={board}
			columns={columns}
			labels={labels}
			month="2099-12"
			{...props}
			cards={shown}
			openCardId={open ?? undefined}
			onOpenCard={setOpen}
			actions={actions({
				addCard: async (card) =>
					setShown((all) => [...all, { ...card, id: "new", labelIds: [] }]),
				updateCard: async (id, changes) => {
					await saving;
					setShown((all) =>
						all.map((card) =>
							card.id === id ? { ...card, ...changes } : card,
						),
					);
				},
				moveCard: (id, columnId) =>
					setShown((all) => {
						const moved = all.filter((card) => card.id === id);
						return [
							...all.filter((card) => card.id !== id),
							...moved.map((card) => ({ ...card, columnId })),
						];
					}),
				deleteCard: async (id) =>
					setShown((all) => all.filter((card) => card.id !== id)),
				tickLabel: async (id, labelId, on) =>
					setShown((all) =>
						all.map((card) =>
							card.id === id
								? { ...card, labelIds: on ? [labelId] : [] }
								: card,
						),
					),
			})}
		/>
	);
}

describe("BoardPage's focus after a dialog closes", () => {
	const dueOn = (id: string, day: string) =>
		cards.map((card) => (card.id === id ? { ...card, dueOn: day } : card));

	function renderLive(props: ComponentProps<typeof LivePage> = {}) {
		// jsdom has none, and a Column scrolls to a Card added to it.
		const original = Element.prototype.scrollTo;
		Element.prototype.scrollTo = () => {};
		onTestFinished(() => {
			Element.prototype.scrollTo = original;
		});
		render(<LivePage {...props} />);
		return userEvent.setup();
	}

	/** A save that ends when `save` is called. */
	function slowSave() {
		let save = () => {};
		const saving = new Promise<void>((resolve) => {
			save = resolve;
		});
		return { save: () => save(), saving };
	}

	const cardIn = (list: string, title: string) =>
		within(screen.getByRole("list", { name: list })).getByRole("button", {
			name: new RegExp(`^${title}`),
		});
	const viewTab = (name: string) => screen.getByRole("tab", { name });
	const addCardIn = (column: string) =>
		within(screen.getByRole("listitem", { name: column })).getByRole("button", {
			name: "Add card",
		});

	/** Closes the open dialog with Escape, and waits until it is gone. */
	async function pressEscape(user: ReturnType<typeof userEvent.setup>) {
		await user.keyboard("{Escape}");
		await waitFor(() =>
			expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
		);
	}

	it.each(["board", "template"] as const)(
		"goes back to the Card, on a %s",
		async (kind) => {
			const user = renderLive({ kind });

			await user.click(cardIn("Cards in To do", "Sow peas"));
			await pressEscape(user);

			await waitFor(() =>
				expect(cardIn("Cards in To do", "Sow peas")).toHaveFocus(),
			);
		},
	);

	it("goes back to the Card from the close button", async () => {
		const user = renderLive();

		await user.click(cardIn("Cards in To do", "Sow peas"));
		await user.click(screen.getByRole("button", { name: "Close" }));

		await waitFor(() =>
			expect(cardIn("Cards in To do", "Sow peas")).toHaveFocus(),
		);
	});

	it("goes to the Card in the Column it moved to", async () => {
		const user = renderLive();

		await user.click(cardIn("Cards in To do", "Dig beds"));
		await user.click(screen.getByRole("button", { name: "Column: To do" }));
		await user.click(screen.getByRole("menuitemradio", { name: "Done" }));
		await pressEscape(user);

		await waitFor(() =>
			expect(cardIn("Cards in Done", "Dig beds")).toHaveFocus(),
		);
	});

	it.each([
		["board", "tab", "Board"],
		["template", "button", "Template actions"],
	] as const)(
		"goes to the header when the Card is deleted, on a %s",
		async (kind, role, name) => {
			const user = renderLive({ kind });

			await user.click(cardIn("Cards in To do", "Dig beds"));
			await pickFromMenu(user, "Card actions", "Delete card");
			await user.click(screen.getByRole("button", { name: "Delete" }));

			await waitFor(() =>
				expect(screen.getByRole(role, { name })).toHaveFocus(),
			);
		},
	);

	it("goes to the view tab when the Label filter hides the Card", async () => {
		const user = renderLive({
			cards: cards.map((card) => ({ ...card, labelIds: ["weeds"] })),
			labelFilter: ["weeds"],
		});

		await user.click(cardIn("Cards in To do", "Dig beds"));
		await user.click(
			screen.getByRole("button", { name: /^(Labels:|Add labels)/ }),
		);
		await user.click(screen.getByRole("checkbox", { name: "Weeds" }));
		await user.keyboard("{Escape}");
		await pressEscape(user);

		await waitFor(() => expect(viewTab("Board")).toHaveFocus());
	});

	it("goes to the Card when a link to it opened the page", async () => {
		const user = renderLive({ openCardId: "buy" });

		await pressEscape(user);

		await waitFor(() =>
			expect(cardIn("Cards in Done", "Buy seeds")).toHaveFocus(),
		);
	});

	it("goes back to the Card in the calendar", async () => {
		const user = renderLive({
			view: "calendar",
			cards: dueOn("dig", "2099-12-24"),
		});

		await user.click(cardIn("Days", "Dig beds"));
		await pressEscape(user);

		await waitFor(() => expect(cardIn("Days", "Dig beds")).toHaveFocus());
	});

	it("follows the Card to its new day, even when that saves after closing", async () => {
		const { save, saving } = slowSave();
		const user = renderLive({
			view: "calendar",
			cards: dueOn("dig", "2099-12-24"),
			saving,
		});
		await user.click(cardIn("Days", "Dig beds"));
		await user.click(screen.getByRole("button", { name: /^Due/ }));
		await user.click(screen.getByRole("button", { name: /December 29th/ }));
		await pressEscape(user);
		const before = cardIn("Days", "Dig beds");
		await waitFor(() => expect(before).toHaveFocus());

		save();

		await waitFor(() => expect(before).not.toBeInTheDocument());
		await waitFor(() => expect(cardIn("Days", "Dig beds")).toHaveFocus());
	});

	it("follows the Card from the “more” button to its new day", async () => {
		const { save, saving } = slowSave();
		const user = renderLive({
			view: "calendar",
			cards: [...cards, { ...cards[0], id: "rake", title: "Rake" }].map(
				(card) => ({ ...card, dueOn: "2099-12-24" }),
			),
			saving,
		});
		const more = () => screen.getByRole("button", { name: /^\+\d more/ });
		await user.click(more());
		await user.click(
			within(screen.getByRole("dialog")).getByRole("button", { name: "Rake" }),
		);
		await user.click(screen.getByRole("button", { name: /^Due/ }));
		await user.click(screen.getByRole("button", { name: /December 29th/ }));
		await pressEscape(user);
		await waitFor(() => expect(more()).toHaveFocus());

		save();

		await waitFor(() => expect(cardIn("Days", "Rake")).toHaveFocus());
		expect(more()).toBeInTheDocument();
	});

	it("goes from the view tab to the Card once it is saved on a day shown", async () => {
		const { save, saving } = slowSave();
		const user = renderLive({
			view: "calendar",
			openCardId: "dig",
			cards: dueOn("dig", "2099-11-24"),
			saving,
		});
		await user.click(screen.getByRole("button", { name: /^Due/ }));
		await user.click(
			screen.getByRole("button", { name: "Go to the Next Month" }),
		);
		await user.click(screen.getByRole("button", { name: /December 12th/ }));
		await pressEscape(user);
		await waitFor(() => expect(viewTab("Calendar")).toHaveFocus());

		save();

		await waitFor(() => expect(cardIn("Days", "Dig beds")).toHaveFocus());
	});

	it("doesn't follow the Card once the User has moved on", async () => {
		const { save, saving } = slowSave();
		const user = renderLive({
			view: "calendar",
			cards: dueOn("dig", "2099-12-24"),
			saving,
		});
		await user.click(cardIn("Days", "Dig beds"));
		await user.click(screen.getByRole("button", { name: /^Due/ }));
		await user.click(screen.getByRole("button", { name: /December 29th/ }));
		await pressEscape(user);
		const before = cardIn("Days", "Dig beds");
		await waitFor(() => expect(before).toHaveFocus());
		await user.click(screen.getByRole("button", { name: "Board actions" }));
		await user.keyboard("{Escape}");

		save();

		await waitFor(() => expect(before).not.toBeInTheDocument());
		expect(screen.getByRole("button", { name: "Board actions" })).toHaveFocus();
	});

	it("goes to the view tab when a Card is deleted in the calendar", async () => {
		const user = renderLive({
			view: "calendar",
			cards: dueOn("dig", "2099-12-24"),
		});

		await user.click(cardIn("Days", "Dig beds"));
		await pickFromMenu(user, "Card actions", "Delete card");
		await user.click(screen.getByRole("button", { name: "Delete" }));

		await waitFor(() => expect(viewTab("Calendar")).toHaveFocus());
	});

	it("goes to the view tab when the Card moved to another month", async () => {
		const user = renderLive({
			view: "calendar",
			cards: dueOn("dig", "2099-12-24"),
		});

		await user.click(cardIn("Days", "Dig beds"));
		await user.click(screen.getByRole("button", { name: /^Due/ }));
		await user.click(
			screen.getByRole("button", { name: "Go to the Next Month" }),
		);
		await user.click(screen.getByRole("button", { name: /January 12th/ }));
		await pressEscape(user);

		await waitFor(() => expect(viewTab("Calendar")).toHaveFocus());
	});

	it("goes back to the Add card button when the New card dialog is closed", async () => {
		const user = renderLive();

		await user.click(addCardIn("Doing"));
		await user.click(screen.getByRole("button", { name: "Close" }));

		await waitFor(() => expect(addCardIn("Doing")).toHaveFocus());
	});

	it("goes back to the Add card button when a new Card is created", async () => {
		const user = renderLive();

		await user.click(addCardIn("Done"));
		await user.keyboard("Weed{Enter}");

		await waitFor(() => expect(addCardIn("Done")).toHaveFocus());
		expect(cardTitles("Done")).toEqual(["Buy seeds", "Weed"]);
	});
});

describe("BoardPage's formats and editor", () => {
	it("load once the Board is there and the browser is idle, so the first Card shows its text at once", async () => {
		// As on a new page: no Card was opened yet.
		vi.resetModules();
		const fresh = await import("./BoardPage");
		const load = vi.fn();
		vi.doMock("#/features/cards/DescriptionEditor", async (original) => {
			load();
			return original();
		});
		onTestFinished(() => vi.doUnmock("#/features/cards/DescriptionEditor"));
		let becomeIdle = () => {};
		vi.stubGlobal("requestIdleCallback", (task: () => void) => {
			becomeIdle = task;
			return 1;
		});
		vi.stubGlobal("cancelIdleCallback", () => {});
		const page = (openCardId?: string) => (
			<fresh.BoardPage
				board={{ name: "Garden" }}
				kind="template"
				columns={columns}
				cards={cards.map((card) => ({
					...card,
					description: "Use the **fork**",
				}))}
				actions={actions()}
				openCardId={openCardId}
				onOpenCard={() => {}}
			/>
		);

		const { rerender, unmount } = render(page());
		expect(screen.getByRole("button", { name: "Dig beds" })).toBeVisible();
		await new Promise((done) => setTimeout(done, 50));
		expect(load).not.toHaveBeenCalled();
		becomeIdle();
		await vi.waitFor(() => expect(load).toHaveBeenCalled());
		// All of what it imports, too.
		await vi.dynamicImportSettled();
		rerender(page("dig"));

		expect(screen.getByText("fork").tagName).toBe("STRONG");
		expect(screen.getByRole("textbox", { name: "Description" })).toBeVisible();
		// While there still is a `cancelIdleCallback`.
		unmount();
	});
});
