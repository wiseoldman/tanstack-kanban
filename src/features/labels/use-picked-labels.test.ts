import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { usePickedLabels } from "./use-picked-labels";

const make = (dig: string[], sow: string[] = []) => [
	{ id: "dig", labelIds: dig },
	{ id: "sow", labelIds: sow },
];

const cards = make(["weeds"]);

function deferred() {
	let resolve = () => {};
	let reject = (_: unknown) => {};
	const promise = new Promise<void>((res, rej) => {
		resolve = res;
		reject = rej;
	});
	return { promise, resolve, reject };
}

/** A `persist` whose saves wait to be resolved or rejected, in call order. */
function slowSaves() {
	const saves: Array<ReturnType<typeof deferred>> = [];
	const persist = vi.fn((_cardId: string, _labelId: string, _on: boolean) => {
		const save = deferred();
		saves.push(save);
		return save.promise;
	});
	const save = (index: number) => {
		const found = saves[index];
		if (!found) throw new Error(`save ${index} hasn't started`);
		return found;
	};
	return { persist, save };
}

function render(persist: Parameters<typeof usePickedLabels>[1]) {
	return renderHook(({ current }) => usePickedLabels(current, persist), {
		initialProps: { current: cards },
	});
}

const ticked = (
	result: { current: ReturnType<typeof usePickedLabels> },
	cardId = "dig",
) => [...(result.current.cards.find((c) => c.id === cardId)?.labelIds ?? [])];

describe("usePickedLabels", () => {
	it("shows the Cards as given", () => {
		const { result } = render(vi.fn());

		expect(result.current.cards).toBe(cards);
	});

	it("shows a tick and an untick at once, before either is saved", async () => {
		const { persist } = slowSaves();
		const { result } = render(persist);

		await act(async () => {
			void result.current.pick("dig", "bugs", true);
		});
		expect(ticked(result)).toEqual(["weeds", "bugs"]);

		await act(async () => {
			void result.current.pick("dig", "weeds", false);
		});
		expect(ticked(result)).toEqual(["bugs"]);
		expect(ticked(result, "sow")).toEqual([]);
	});

	it("saves one at a time, in the order made, and keeps the last tick of a box toggled on, off, on", async () => {
		const { persist, save } = slowSaves();
		const { result, rerender } = render(persist);

		await act(async () => {
			void result.current.pick("dig", "bugs", true);
			void result.current.pick("dig", "bugs", false);
			void result.current.pick("dig", "bugs", true);
		});
		expect(ticked(result)).toEqual(["weeds", "bugs"]);
		expect(persist.mock.calls).toEqual([["dig", "bugs", true]]);

		// The page reloads after each save; the ticks don't flicker back.
		await act(async () => save(0).resolve());
		rerender({ current: make(["weeds", "bugs"]) });
		expect(ticked(result)).toEqual(["weeds", "bugs"]);
		await act(async () => save(1).resolve());
		rerender({ current: make(["weeds"]) });
		expect(ticked(result)).toEqual(["weeds", "bugs"]);
		await act(async () => save(2).resolve());

		expect(persist.mock.calls).toEqual([
			["dig", "bugs", true],
			["dig", "bugs", false],
			["dig", "bugs", true],
		]);
		// Until the saved state reaches the page, and then it is the page's.
		expect(ticked(result)).toEqual(["weeds", "bugs"]);
		const saved = make(["bugs", "weeds"]);
		rerender({ current: saved });
		expect(result.current.cards).toBe(saved);
	});

	it("keeps several boxes ticked one after another, on two Cards", async () => {
		const { persist, save } = slowSaves();
		const { result, rerender } = render(persist);

		await act(async () => {
			void result.current.pick("dig", "bugs", true);
			void result.current.pick("dig", "later", true);
			void result.current.pick("sow", "bugs", true);
			void result.current.pick("dig", "weeds", false);
		});
		await act(async () => save(0).resolve());
		rerender({ current: make(["weeds", "bugs"]) });

		expect(ticked(result)).toEqual(["bugs", "later"]);
		expect(ticked(result, "sow")).toEqual(["bugs"]);

		await act(async () => save(1).resolve());
		await act(async () => save(2).resolve());
		await act(async () => save(3).resolve());
		expect(persist).toHaveBeenCalledTimes(4);
		expect(ticked(result)).toEqual(["bugs", "later"]);
		expect(ticked(result, "sow")).toEqual(["bugs"]);
	});

	it("rolls back only the change that failed, rejects, and still saves the rest", async () => {
		const { persist, save } = slowSaves();
		const { result } = render(persist);
		const failed = vi.fn();

		await act(async () => {
			result.current.pick("dig", "bugs", true).catch(failed);
			void result.current.pick("dig", "later", true);
		});
		await act(async () => save(0).reject(new Error("down")));

		expect(failed).toHaveBeenCalledOnce();
		expect(ticked(result)).toEqual(["weeds", "later"]);
		await act(async () => save(1).resolve());
		expect(persist).toHaveBeenCalledTimes(2);
		expect(ticked(result)).toEqual(["weeds", "later"]);
	});

	it("keeps a later tick of the same box when an earlier save fails", async () => {
		const { persist, save } = slowSaves();
		const { result } = render(persist);

		await act(async () => {
			result.current.pick("dig", "bugs", true).catch(() => {});
			void result.current.pick("dig", "bugs", false);
			void result.current.pick("dig", "bugs", true);
		});
		await act(async () => save(0).reject(new Error("down")));

		expect(ticked(result)).toEqual(["weeds", "bugs"]);
		await act(async () => save(1).resolve());
		await act(async () => save(2).resolve());
		expect(ticked(result)).toEqual(["weeds", "bugs"]);
	});

	it("goes back to what the server holds when the last save of a box fails", async () => {
		const { persist, save } = slowSaves();
		const { result, rerender } = render(persist);

		await act(async () => {
			void result.current.pick("dig", "bugs", true);
			result.current.pick("dig", "bugs", false).catch(() => {});
		});
		await act(async () => save(0).resolve());
		rerender({ current: make(["weeds", "bugs"]) });
		await act(async () => save(1).reject(new Error("down")));

		expect(ticked(result)).toEqual(["weeds", "bugs"]);
	});
});
