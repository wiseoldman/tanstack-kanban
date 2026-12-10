import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	onTestFinished,
	vi,
} from "vitest";

import { type BoardActions, BoardNotFound, BoardPage } from "./BoardPage";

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
		moveColumn: vi.fn(async () => {}),
		addCard: vi.fn(async () => {}),
		updateCard: vi.fn(async () => {}),
		moveCard: vi.fn(async () => {}),
		deleteCard: vi.fn(async () => {}),
		createLabel: vi.fn(async () => "new-label"),
		updateLabel: vi.fn(async () => {}),
		deleteLabel: vi.fn(async () => {}),
		addCardLabel: vi.fn(async () => {}),
		removeCardLabel: vi.fn(async () => {}),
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
		/>,
	);
	return {
		actions: given,
		onOpenCard,
		onLabelFilterChange,
		user: userEvent.setup(),
	};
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

	it("deletes the Board only after confirming", async () => {
		const { actions, user } = renderPage();

		await user.click(screen.getByRole("button", { name: "Delete board" }));
		const dialog = screen.getByRole("alertdialog", {
			name: "Delete this board?",
		});
		await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
		expect(actions.deleteBoard).not.toHaveBeenCalled();

		await user.click(screen.getByRole("button", { name: "Delete board" }));
		await user.click(
			within(screen.getByRole("alertdialog")).getByRole("button", {
				name: "Delete",
			}),
		);
		expect(actions.deleteBoard).toHaveBeenCalledOnce();
	});

	it("puts Add column in the header, just before Delete board, not after the Columns", () => {
		renderPage();

		const header = screen.getByRole("banner");
		expect(
			within(header)
				.getAllByRole("button")
				.map((b) => b.textContent),
		).toEqual(["Garden", "Add column", "Delete board", "Labels", "Filter"]);
		expect(screen.getAllByRole("button", { name: "Add column" })).toHaveLength(
			1,
		);
	});

	it("adds a Column through the Add column dialog", async () => {
		const { actions, user } = renderPage();

		await user.click(screen.getByRole("button", { name: "Add column" }));
		const dialog = screen.getByRole("dialog", { name: "Add column" });
		await user.type(within(dialog).getByLabelText("Name"), "Review{Enter}");

		expect(actions.addColumn).toHaveBeenCalledExactlyOnceWith("Review");
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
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

	it("gives each Column a handle to move it with", () => {
		renderPage();

		expect(
			screen.getByRole("button", { name: "Move column Doing" }),
		).toBeInTheDocument();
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
			within(dialog).getByRole("combobox", { name: "Column" }),
		).toHaveValue("doing");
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
		expect(
			within(dialog).getByRole("textbox", { name: "Description" }),
		).toHaveValue("Peas.");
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

	it("moves the open Card to the bottom of the Column picked in Move to, at once", async () => {
		const given = actions({
			moveCard: vi.fn(() => new Promise<void>(() => {})),
		});
		const { user } = renderPage(given, columns, { openCardId: "dig" });

		await user.click(screen.getByRole("button", { name: "Move to" }));
		await user.click(screen.getByRole("menuitemradio", { name: "Done" }));

		expect(given.moveCard).toHaveBeenCalledWith("dig", "done", 1);
		expect(cardTitles("Done")).toEqual(["Buy seeds", "Dig beds"]);
		expect(cardTitles("To do")).toEqual(["Sow peas"]);
		expect(screen.getByRole("dialog")).toHaveTextContent("In Done");
	});

	it("deletes the open Card after confirming, and closes the dialog", async () => {
		const given = actions();
		const { onOpenCard, user } = renderPage(given, columns, {
			openCardId: "dig",
		});

		await user.click(screen.getByRole("button", { name: "Delete card" }));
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

describe("BoardPage for a Template", () => {
	function renderTemplate(given = actions()) {
		render(
			<BoardPage
				kind="template"
				board={{ name: "Sprint" }}
				columns={columns}
				cards={cards}
				labels={labels}
				actions={given}
				headerActions={<button type="button">Use template</button>}
				onOpenCard={() => {}}
			/>,
		);
		return { actions: given, user: userEvent.setup() };
	}

	it("has rename, its header actions, Add column and Delete template in the header", () => {
		renderTemplate();

		expect(
			within(screen.getByRole("banner"))
				.getAllByRole("button")
				.map((b) => b.textContent),
		).toEqual([
			"Sprint",
			"Use template",
			"Add column",
			"Delete template",
			"Labels",
			"Filter",
		]);
	});

	it("renames the Template when its name is clicked", async () => {
		const { actions, user } = renderTemplate();

		await user.click(screen.getByRole("button", { name: "Sprint" }));
		const input = screen.getByRole("textbox", { name: "Template name" });
		await user.clear(input);
		await user.type(input, "Weekly{Enter}");

		expect(actions.renameBoard).toHaveBeenCalledExactlyOnceWith("Weekly");
	});

	it("deletes the Template only after confirming, saying Boards made from it stay", async () => {
		const { actions, user } = renderTemplate();

		await user.click(screen.getByRole("button", { name: "Delete template" }));
		const dialog = screen.getByRole("alertdialog", {
			name: "Delete this template?",
		});
		expect(dialog).toHaveTextContent("Boards made from it stay as they are");
		await user.click(within(dialog).getByRole("button", { name: "Delete" }));

		expect(actions.deleteBoard).toHaveBeenCalledOnce();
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

		expect(onLabelFilterChange).toHaveBeenCalledWith([]);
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
		expect(tabs.map((tab) => tab.textContent)).toEqual([
			"To do",
			"Doing",
			"Done",
		]);
		expect(tabs[0]).toHaveAttribute("aria-selected", "true");
	});

	it("has no tabs when the Board has no Columns", () => {
		renderPage(actions(), []);

		expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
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
		expect(selectedTab()).toBe("Doing");

		scrollTo(500);
		expect(selectedTab()).toBe("Done");
	});

	it("keeps a picked tab selected while the list scrolls past other Columns to it", async () => {
		stubScrollIntoView();
		const { user } = renderPage();
		const scrollTo = layOutColumns();

		await user.click(screen.getByRole("tab", { name: "Done" }));
		scrollTo(320);
		expect(selectedTab()).toBe("Done");
		scrollTo(500);
		expect(selectedTab()).toBe("Done");

		// Once there, the tabs follow the User's swipes again.
		scrollTo(320);
		expect(selectedTab()).toBe("Doing");
	});

	it("follows the User's swipe again when they take over before a picked Column is reached", async () => {
		stubScrollIntoView();
		const { user } = renderPage();
		const scrollTo = layOutColumns();

		await user.click(screen.getByRole("tab", { name: "Done" }));
		fireEvent.touchStart(screen.getByRole("list", { name: "Columns" }));
		scrollTo(320);

		expect(selectedTab()).toBe("Doing");
	});
});

/** The name of the selected Column tab. */
const selectedTab = () =>
	screen
		.getAllByRole("tab")
		.find((tab) => tab.getAttribute("aria-selected") === "true")?.textContent;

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
