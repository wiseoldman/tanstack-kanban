import { QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { moveCardFn } from "#/features/cards/cards.functions";
import {
	addCardLabelFn,
	removeCardLabelFn,
} from "#/features/labels/labels.functions";
import { createQueryClient } from "#/query-client";

import { refreshView, viewKey } from "./board-queries";
import { moveColumnFn } from "./boards.functions";
import { useInstantChanges, useView } from "./instant-changes";

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
vi.mock("./boards.functions", () => ({ moveColumnFn: vi.fn() }));
vi.mock("#/features/cards/cards.functions", () => ({ moveCardFn: vi.fn() }));
vi.mock("#/features/labels/labels.functions", () => ({
	addCardLabelFn: vi.fn(),
	removeCardLabelFn: vi.fn(),
}));

const holder = { boardId: "garden" };

/** What the server holds: Columns by name, Cards as "column:title+label+label". */
function view(columns: string[], cards: string[]) {
	return {
		columns: columns.map((name) => ({ id: name })),
		cards: cards.map((card) => {
			const [place = "", ...labelIds] = card.split("+");
			const [columnId = "", id = ""] = place.split(":");
			return { id, columnId, labelIds };
		}),
	};
}
type View = ReturnType<typeof view>;

function deferred<T = void>() {
	let resolve = (_: T) => {};
	let reject = (_: unknown) => {};
	const promise = new Promise<T>((res, rej) => {
		resolve = res;
		reject = rej;
	});
	return { promise, resolve, reject };
}

/** Every save, in the order it reached the server, waiting to be answered. */
let saves: Array<{
	sent: unknown[];
	resolve: () => void;
	reject: (error: unknown) => void;
}>;

/** Everything after a promise settles, React Query's timers included. */
const settled = () => act(() => new Promise((done) => setTimeout(done, 5)));

beforeEach(() => {
	vi.mocked(toast.error).mockClear();
	saves = [];
	const save = (...sent: unknown[]) => {
		const answer = deferred<void>();
		saves.push({
			sent,
			resolve: () => answer.resolve(),
			reject: answer.reject,
		});
		return answer.promise as Promise<never>;
	};
	vi.mocked(moveColumnFn).mockImplementation(({ data }) =>
		save("column", data.columnId, data.toIndex),
	);
	vi.mocked(moveCardFn).mockImplementation(({ data }) =>
		save("card", data.cardId, data.columnId, data.toIndex),
	);
	vi.mocked(addCardLabelFn).mockImplementation(({ data }) =>
		save("tick", data.cardId, data.labelId),
	);
	vi.mocked(removeCardLabelFn).mockImplementation(({ data }) =>
		save("untick", data.cardId, data.labelId),
	);
});

const sent = () => saves.map((save) => save.sent);
const answer = async (index: number, how: "saved" | "failed") => {
	const save = saves[index];
	if (!save) throw new Error(`save ${index} hasn't started`);
	if (how === "saved") save.resolve();
	else save.reject(new Error("down"));
	await settled();
};

/**
 * Shows `initial`. `server.now` is what the next refresh reads; `renders` is
 * everything shown, however briefly.
 */
async function show(initial: View) {
	const client = createQueryClient();
	const server = {
		now: initial as View | null,
		read: vi.fn(async (): Promise<View | null> => server.now),
	};
	const query = {
		queryKey: viewKey(holder),
		queryFn: () => server.read(),
	};
	await client.fetchQuery(query);
	const describeView = (shown: View | null) =>
		shown && {
			columns: shown.columns.map((column) => column.id).join(),
			cards: shown.cards
				.map((c) => [`${c.columnId}:${c.id}`, ...c.labelIds].join("+"))
				.join(" "),
		};
	const renders: Array<ReturnType<typeof describeView>> = [];
	const { result } = renderHook(
		() => {
			const shown = useView(query);
			renders.push(describeView(shown));
			return { shown, ...useInstantChanges(holder) };
		},
		{
			wrapper: ({ children }: { children: ReactNode }) => (
				<QueryClientProvider client={client}>{children}</QueryClientProvider>
			),
		},
	);
	return {
		server,
		renders,
		client,
		get columns() {
			return describeView(result.current.shown)?.columns;
		},
		get cards() {
			return describeView(result.current.shown)?.cards;
		},
		get shown() {
			return result.current.shown;
		},
		change: (make: (changes: typeof result.current) => void) =>
			act(async () => make(result.current)),
		refresh: async () => {
			await act(() => refreshView(client, holder));
			await settled();
		},
	};
}

describe("moving a Column", () => {
	const initial = view(["A", "B", "C"], []);

	it("shows at once, before the save finishes, and saves it", async () => {
		const page = await show(initial);
		expect(page.columns).toBe("A,B,C");

		await page.change((c) => c.moveColumn("C", 0));

		expect(page.columns).toBe("C,A,B");
		expect(sent()).toEqual([["column", "C", 0]]);
	});

	it("shows in the same render as the drop, not one later", async () => {
		const page = await show(initial);

		const before = page.renders.length;
		await page.change((c) => c.moveColumn("C", 0));

		expect(page.renders[before]?.columns).toBe("C,A,B");
	});

	it("goes back and says so when the save fails", async () => {
		const page = await show(initial);

		await page.change((c) => c.moveColumn("A", 2));
		await answer(0, "failed");

		expect(page.columns).toBe("A,B,C");
		expect(vi.mocked(toast.error).mock.calls).toEqual([
			["Couldn't move the column, so it's back where it was."],
		]);
	});

	it("saves quick moves one at a time, in the order made, and shows them all meanwhile", async () => {
		const page = await show(initial);

		await page.change((c) => {
			c.moveColumn("C", 0);
			c.moveColumn("B", 0);
		});
		expect(page.columns).toBe("B,C,A");
		expect(sent()).toEqual([["column", "C", 0]]);

		page.server.now = view(["C", "A", "B"], []);
		await answer(0, "saved");
		expect(page.columns).toBe("B,C,A");
		expect(sent()).toEqual([
			["column", "C", 0],
			["column", "B", 0],
		]);

		page.server.now = view(["B", "C", "A"], []);
		await answer(1, "saved");
		expect(page.columns).toBe("B,C,A");
	});

	it("undoes the moves made after a failed one too, without saving them", async () => {
		const page = await show(initial);

		await page.change((c) => {
			c.moveColumn("C", 0);
			c.moveColumn("B", 0);
		});
		await answer(0, "failed");

		expect(page.columns).toBe("A,B,C");
		expect(sent()).toHaveLength(1);
		expect(toast.error).toHaveBeenCalledOnce();

		// The next move starts afresh.
		await page.change((c) => c.moveColumn("B", 0));
		expect(sent()[1]).toEqual(["column", "B", 0]);
	});

	it("ignores a move to where the Column already is", async () => {
		const page = await show(initial);

		await page.change((c) => c.moveColumn("B", 1));

		expect(sent()).toEqual([]);
	});

	it("never shows the old order again, even when the refresh after the save is slow", async () => {
		const page = await show(initial);
		const slow = deferred<View>();
		page.server.read.mockReturnValueOnce(slow.promise);

		await page.change((c) => c.moveColumn("C", 0));
		const moved = page.renders.length - 1;
		await answer(0, "saved");
		slow.resolve(view(["C", "A", "B"], []));
		await settled();

		expect(
			new Set(page.renders.slice(moved).map((shown) => shown?.columns)),
		).toEqual(new Set(["C,A,B"]));
	});
});

describe("moving a Card", () => {
	const initial = view(
		["todo", "done"],
		["todo:A", "todo:B", "todo:C", "done:X"],
	);

	it("shows at once within its Column, and saves it", async () => {
		const page = await show(initial);

		await page.change((c) => c.moveCard("C", "todo", 0));

		expect(page.cards).toBe("todo:C todo:A todo:B done:X");
		expect(sent()).toEqual([["card", "C", "todo", 0]]);
	});

	it("shows at once in another Column, at the index given", async () => {
		const page = await show(initial);

		await page.change((c) => c.moveCard("A", "done", 1));

		expect(page.cards).toBe("todo:B todo:C done:X done:A");
	});

	it("moves into an empty Column", async () => {
		const page = await show(initial);

		await page.change((c) => c.moveCard("B", "later", 0));

		expect(page.cards).toContain("later:B");
	});

	it("goes back and says so when the save fails", async () => {
		const page = await show(initial);

		await page.change((c) => c.moveCard("A", "done", 0));
		await answer(0, "failed");

		expect(page.cards).toBe("todo:A todo:B todo:C done:X");
		expect(vi.mocked(toast.error).mock.calls).toEqual([
			["Couldn't move the card, so it's back where it was."],
		]);
	});

	it("keeps showing a move that changes only the Card's Column once it is saved", async () => {
		const page = await show(initial);
		page.server.read.mockReturnValueOnce(new Promise(() => {}));

		await page.change((c) => c.moveCard("C", "done", 0));
		await answer(0, "saved");

		expect(page.cards).toBe("todo:A todo:B done:C done:X");
	});

	it("ignores a move to where the Card already is", async () => {
		const page = await show(initial);

		await page.change((c) => {
			c.moveCard("B", "todo", 1);
			c.moveCard("X", "done", 5);
		});

		expect(sent()).toEqual([]);
	});

	it("keeps a Column move made after a Card move that fails", async () => {
		const page = await show(initial);

		await page.change((c) => {
			c.moveCard("A", "done", 0);
			c.moveColumn("done", 0);
		});
		await answer(0, "failed");

		expect(page.cards).toBe("todo:A todo:B todo:C done:X");
		expect(page.columns).toBe("done,todo");
		expect(sent()[1]).toEqual(["column", "done", 0]);
	});
});

describe("ticking a Label", () => {
	const initial = view(["todo"], ["todo:dig+weeds", "todo:sow"]);

	it("shows a tick and an untick at once, before either is saved", async () => {
		const page = await show(initial);

		await page.change((c) => void c.tickLabel("dig", "bugs", true));
		expect(page.cards).toBe("todo:dig+weeds+bugs todo:sow");

		await page.change((c) => void c.tickLabel("dig", "weeds", false));
		expect(page.cards).toBe("todo:dig+bugs todo:sow");
	});

	it("saves one at a time, in the order made, and keeps the last tick of a box toggled on, off, on", async () => {
		const page = await show(initial);

		await page.change((c) => {
			void c.tickLabel("dig", "bugs", true);
			void c.tickLabel("dig", "bugs", false);
			void c.tickLabel("dig", "bugs", true);
		});
		expect(sent()).toEqual([["tick", "dig", "bugs"]]);
		const made = page.renders.length - 1;

		page.server.now = view(["todo"], ["todo:dig+weeds+bugs", "todo:sow"]);
		await answer(0, "saved");
		page.server.now = view(["todo"], ["todo:dig+weeds", "todo:sow"]);
		await answer(1, "saved");
		page.server.now = view(["todo"], ["todo:dig+weeds+bugs", "todo:sow"]);
		await answer(2, "saved");

		expect(sent()).toEqual([
			["tick", "dig", "bugs"],
			["untick", "dig", "bugs"],
			["tick", "dig", "bugs"],
		]);
		expect(
			new Set(page.renders.slice(made).map((shown) => shown?.cards)),
		).toEqual(new Set(["todo:dig+weeds+bugs todo:sow"]));
	});

	it("keeps several boxes ticked one after another, on two Cards", async () => {
		const page = await show(initial);

		await page.change((c) => {
			void c.tickLabel("dig", "bugs", true);
			void c.tickLabel("dig", "later", true);
			void c.tickLabel("sow", "bugs", true);
			void c.tickLabel("dig", "weeds", false);
		});
		page.server.now = view(["todo"], ["todo:dig+weeds+bugs", "todo:sow"]);
		await answer(0, "saved");
		expect(page.cards).toBe("todo:dig+bugs+later todo:sow+bugs");

		page.server.now = view(["todo"], ["todo:dig+bugs+later", "todo:sow+bugs"]);
		for (const index of [1, 2, 3]) await answer(index, "saved");
		expect(page.cards).toBe("todo:dig+bugs+later todo:sow+bugs");
	});

	it("undoes only the tick that failed, rejects, and still saves the rest", async () => {
		const page = await show(initial);
		const failed = vi.fn();

		await page.change((c) => {
			c.tickLabel("dig", "bugs", true).catch(failed);
			void c.tickLabel("dig", "later", true);
		});
		await answer(0, "failed");

		expect(failed).toHaveBeenCalledOnce();
		expect(page.cards).toBe("todo:dig+weeds+later todo:sow");
		expect(sent()[1]).toEqual(["tick", "dig", "later"]);
	});

	it("keeps a later tick of the same box when an earlier save fails", async () => {
		const page = await show(initial);

		await page.change((c) => {
			c.tickLabel("dig", "bugs", true).catch(() => {});
			void c.tickLabel("dig", "bugs", false);
			void c.tickLabel("dig", "bugs", true);
		});
		await answer(0, "failed");
		expect(page.cards).toBe("todo:dig+weeds+bugs todo:sow");

		await answer(1, "saved");
		page.server.now = view(["todo"], ["todo:dig+weeds+bugs", "todo:sow"]);
		await answer(2, "saved");
		expect(page.cards).toBe("todo:dig+weeds+bugs todo:sow");
	});

	it("goes back to what the server holds when the last save of a box fails", async () => {
		const page = await show(initial);

		await page.change((c) => {
			void c.tickLabel("dig", "bugs", true);
			c.tickLabel("dig", "bugs", false).catch(() => {});
		});
		page.server.now = view(["todo"], ["todo:dig+weeds+bugs", "todo:sow"]);
		await answer(0, "saved");
		await answer(1, "failed");

		expect(page.cards).toBe("todo:dig+weeds+bugs todo:sow");
	});
});

describe("a refresh while changes are saving", () => {
	const initial = view(["todo", "done"], ["todo:A", "todo:B", "done:X"]);

	it("shows what changed elsewhere, with the unsaved changes still on top", async () => {
		const page = await show(initial);
		await page.change((c) => {
			c.moveCard("B", "todo", 0);
			c.moveColumn("done", 0);
			void c.tickLabel("X", "bugs", true);
		});
		const made = page.renders.length;

		page.server.now = view(
			["todo", "done"],
			["todo:A", "todo:B", "todo:new", "done:X"],
		);
		await page.refresh();

		expect(page.columns).toBe("done,todo");
		expect(page.cards).toBe("todo:B todo:A todo:new done:X+bugs");
		expect(
			page.renders
				.slice(made)
				.filter((shown) => shown?.columns !== "done,todo"),
		).toEqual([]);
	});

	it("doesn't show an answer read before a save that is done by the time it arrives", async () => {
		const page = await show(initial);
		const old = deferred<View>();
		await page.change((c) => c.moveCard("B", "todo", 0));
		page.server.read.mockReturnValueOnce(old.promise);
		act(() => void refreshView(page.client, holder));
		await settled();

		page.server.now = view(["todo", "done"], ["todo:B", "todo:A", "done:X"]);
		await answer(0, "saved");
		const saved = page.renders.length - 1;
		old.resolve(initial);
		await settled();

		expect(
			new Set(page.renders.slice(saved).map((shown) => shown?.cards)),
		).toEqual(new Set(["todo:B todo:A done:X"]));
	});

	it("drops nothing on a Card deleted elsewhere: its move is simply not shown", async () => {
		const page = await show(initial);
		await page.change((c) => c.moveCard("B", "done", 0));

		page.server.now = view(["todo", "done"], ["todo:A", "done:X"]);
		await page.refresh();

		expect(page.cards).toBe("todo:A done:X");
	});

	it("shows nothing once the Board is deleted elsewhere", async () => {
		const page = await show(initial);

		page.server.now = null;
		await page.refresh();

		expect(page.shown).toBeNull();
	});
});
