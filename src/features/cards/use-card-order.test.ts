import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { useCardOrder } from "./use-card-order";

/** Cards as "column:title", e.g. "todo:A". */
const make = (...cards: string[]) =>
	cards.map((c) => {
		const [columnId = "", title = ""] = c.split(":");
		return { id: title, columnId, title };
	});
const shown = (cards: ReadonlyArray<{ columnId: string; title: string }>) =>
	cards.map((c) => `${c.columnId}:${c.title}`);

const cards = make("todo:A", "todo:B", "todo:C", "done:X");

function deferred() {
	let resolve = () => {};
	let reject = (_: unknown) => {};
	const promise = new Promise<void>((res, rej) => {
		resolve = res;
		reject = rej;
	});
	return { promise, resolve, reject };
}

describe("useCardOrder", () => {
	it("shows the Cards as given", () => {
		const { result } = renderHook(() => useCardOrder(cards, vi.fn(), vi.fn()));

		expect(shown(result.current.cards)).toEqual([
			"todo:A",
			"todo:B",
			"todo:C",
			"done:X",
		]);
	});

	it("shows a move within a Column at once, and saves it", async () => {
		const save = deferred();
		const persist = vi.fn(() => save.promise);
		const { result } = renderHook(() => useCardOrder(cards, persist, vi.fn()));

		await act(async () => {
			void result.current.move("C", "todo", 0);
		});

		expect(shown(result.current.cards)).toEqual([
			"todo:C",
			"todo:A",
			"todo:B",
			"done:X",
		]);
		expect(persist).toHaveBeenCalledWith("C", "todo", 0);
		await act(async () => save.resolve());
	});

	it("shows a move into another Column at once, at the index given", async () => {
		const { result } = renderHook(() =>
			useCardOrder(cards, () => new Promise(() => {}), vi.fn()),
		);

		await act(async () => {
			void result.current.move("A", "done", 1);
		});
		const inDone = result.current.cards.filter((c) => c.columnId === "done");
		const inTodo = result.current.cards.filter((c) => c.columnId === "todo");

		expect(inDone.map((c) => c.title)).toEqual(["X", "A"]);
		expect(inTodo.map((c) => c.title)).toEqual(["B", "C"]);
	});

	it("moves into an empty Column", async () => {
		const { result } = renderHook(() =>
			useCardOrder(cards, () => new Promise(() => {}), vi.fn()),
		);

		await act(async () => {
			void result.current.move("B", "later", 0);
		});

		expect(result.current.cards.filter((c) => c.columnId === "later")).toEqual([
			{ id: "B", columnId: "later", title: "B" },
		]);
	});

	it("rolls back and reports a failed save", async () => {
		const onFailure = vi.fn();
		const { result } = renderHook(() =>
			useCardOrder(cards, () => Promise.reject(new Error("down")), onFailure),
		);

		await act(() => result.current.move("A", "done", 0));

		expect(result.current.cards).toEqual(cards);
		expect(onFailure).toHaveBeenCalledOnce();
	});

	it("keeps showing a move across Columns until the saved Cards arrive", async () => {
		// Moving the last Card of one Column to the top of the next leaves the
		// Cards in the same sequence: only its Column says it moved.
		const { result, rerender } = renderHook(
			({ current }) => useCardOrder(current, () => Promise.resolve(), vi.fn()),
			{ initialProps: { current: cards } },
		);

		await act(() => result.current.move("C", "done", 0));
		expect(shown(result.current.cards)).toEqual([
			"todo:A",
			"todo:B",
			"done:C",
			"done:X",
		]);

		const saved = make("todo:A", "todo:B", "done:C", "done:X");
		rerender({ current: saved });
		expect(result.current.cards).toBe(saved);
	});

	it("ignores a move to where the Card already is", async () => {
		const persist = vi.fn(() => Promise.resolve());
		const { result } = renderHook(() => useCardOrder(cards, persist, vi.fn()));

		await act(() => result.current.move("B", "todo", 1));
		await act(() => result.current.move("X", "done", 5));

		expect(persist).not.toHaveBeenCalled();
	});
});
