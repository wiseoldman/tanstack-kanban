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

		act(() => {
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

		act(() => {
			void result.current.move("C", 0);
		});
		act(() => {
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

	it("ignores a move to where the Column already is", async () => {
		const persist = vi.fn(() => Promise.resolve());
		const { result } = renderHook(() =>
			useColumnOrder(columns, persist, vi.fn()),
		);

		await act(() => result.current.move("B", 1));

		expect(persist).not.toHaveBeenCalled();
	});
});
