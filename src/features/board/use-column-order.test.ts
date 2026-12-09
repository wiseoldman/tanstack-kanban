import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { useColumnOrder } from "./use-column-order";

const columns = ["A", "B", "C"].map((name) => ({ id: name, name }));
const names = (shown: ReadonlyArray<{ name: string }>) =>
	shown.map((c) => c.name);

/** A promise and the functions that settle it. */
function deferred() {
	let resolve = () => {};
	let reject = (_: unknown) => {};
	const promise = new Promise<void>((res, rej) => {
		resolve = res;
		reject = rej;
	});
	return { promise, resolve, reject };
}

describe("useColumnOrder", () => {
	it("shows the Columns in the order given", () => {
		const { result } = renderHook(() =>
			useColumnOrder(columns, vi.fn(), vi.fn()),
		);

		expect(names(result.current.columns)).toEqual(["A", "B", "C"]);
	});

	it("shows a move at once, before the save finishes, and saves it", async () => {
		const save = deferred();
		const persist = vi.fn(() => save.promise);
		const { result } = renderHook(() =>
			useColumnOrder(columns, persist, vi.fn()),
		);

		await act(async () => {
			void result.current.move("C", 0);
		});

		expect(names(result.current.columns)).toEqual(["C", "A", "B"]);
		expect(persist).toHaveBeenCalledWith("C", 0);
		await act(async () => save.resolve());
	});

	it("rolls back and reports a failed save", async () => {
		const onFailure = vi.fn();
		const { result } = renderHook(() =>
			useColumnOrder(
				columns,
				() => Promise.reject(new Error("down")),
				onFailure,
			),
		);

		await act(() => result.current.move("A", 2));

		expect(names(result.current.columns)).toEqual(["A", "B", "C"]);
		expect(onFailure).toHaveBeenCalledOnce();
	});

	it("shows the saved order once every save is done", async () => {
		const first = deferred();
		const second = deferred();
		const saves = [first, second];
		const { result, rerender } = renderHook(
			({ current }) =>
				useColumnOrder(
					current,
					() => saves.shift()?.promise ?? Promise.resolve(),
					vi.fn(),
				),
			{ initialProps: { current: columns } },
		);

		await act(async () => {
			void result.current.move("C", 0);
		});
		await act(async () => {
			void result.current.move("B", 0);
		});
		expect(names(result.current.columns)).toEqual(["B", "C", "A"]);

		// The first save is back, the second isn't: keep showing both moves.
		await act(async () => first.resolve());
		expect(names(result.current.columns)).toEqual(["B", "C", "A"]);

		// Both saved, and the reloaded order arrives.
		const saved = ["B", "C", "A"].map((name) => ({ id: name, name }));
		rerender({ current: saved });
		await act(async () => second.resolve());
		expect(result.current.columns).toEqual(saved);
	});

	it("saves quick moves one at a time, in the order they were made", async () => {
		const first = deferred();
		const persist = vi
			.fn<(id: string, toIndex: number) => Promise<void>>()
			.mockReturnValueOnce(first.promise)
			.mockResolvedValue(undefined);
		const { result } = renderHook(() =>
			useColumnOrder(columns, persist, vi.fn()),
		);

		await act(async () => {
			void result.current.move("C", 0);
		});
		await act(async () => {
			void result.current.move("B", 0);
		});
		// The second waits for the first: the server must apply them in order.
		expect(persist.mock.calls).toEqual([["C", 0]]);

		await act(async () => first.resolve());
		expect(persist.mock.calls).toEqual([
			["C", 0],
			["B", 0],
		]);
	});

	it("drops the moves made after one whose save failed", async () => {
		const first = deferred();
		const onFailure = vi.fn();
		const persist = vi
			.fn<(id: string, toIndex: number) => Promise<void>>()
			.mockReturnValueOnce(first.promise)
			.mockResolvedValue(undefined);
		const { result } = renderHook(() =>
			useColumnOrder(columns, persist, onFailure),
		);

		await act(async () => {
			void result.current.move("C", 0);
		});
		await act(async () => {
			void result.current.move("B", 0);
		});
		await act(async () => first.reject(new Error("down")));

		// "B to 0" was made on top of the failed move, so it's rolled back too.
		expect(persist).toHaveBeenCalledOnce();
		expect(onFailure).toHaveBeenCalledOnce();
		expect(names(result.current.columns)).toEqual(["A", "B", "C"]);
	});

	it("keeps showing the move until the saved order arrives, even when that is after the save", async () => {
		// The route's reload can resolve a render before the reloaded Columns
		// reach the page: the old order must not flash back in between.
		const { result, rerender } = renderHook(
			({ current }) =>
				useColumnOrder(current, () => Promise.resolve(), vi.fn()),
			{ initialProps: { current: columns } },
		);

		await act(() => result.current.move("C", 0));
		expect(names(result.current.columns)).toEqual(["C", "A", "B"]);

		const saved = ["C", "A", "B"].map((name) => ({ id: name, name }));
		rerender({ current: saved });
		expect(result.current.columns).toEqual(saved);
	});

	it("ignores a move to where the Column already is", async () => {
		const persist = vi.fn(() => Promise.resolve());
		const { result } = renderHook(() =>
			useColumnOrder(columns, persist, vi.fn()),
		);

		await act(() => result.current.move("B", 1));

		expect(persist).not.toHaveBeenCalled();
	});
});
