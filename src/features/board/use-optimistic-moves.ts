import { useRef, useState } from "react";

/** Moves shown before they are saved, and the items to replace them. */
interface Optimistic<T> {
	shown: ReadonlyArray<T>;
	/**
	 * Set once every save is done: the `items` the page held then. The moves
	 * stay on screen until `items` changes from it, because the saved order
	 * can reach the page a render after the save resolves.
	 */
	settledOn?: ReadonlyArray<T>;
}

/**
 * A list as the User sees it while moves are saved: `useColumnOrder` and
 * `useCardOrder` are this with their own kind of move. A move shows at once
 * (optimistic), and `persist` saves the moves one at a time, in the order
 * they were made: each is relative to what the previous move left, so the
 * server must apply them in that order too.
 *
 * `apply` makes a move on the list shown, or returns null when it changes
 * nothing (it is then neither shown nor saved). `same` says whether two lists
 * show the same thing, so a saved list that matches can replace the moves at
 * once.
 *
 * Once every save is done the hook shows `items` again, as soon as it holds
 * the saved order, so the old order never flashes back. A failed save shows
 * `items` straight away, rolling back that move and every move made after it
 * (they were made on top of it, and are dropped unsaved), and calls
 * `onFailure`.
 *
 * `persist` should save, then reload `items`, and reject without reloading.
 */
export function useOptimisticMoves<T, Move extends unknown[]>({
	items,
	apply,
	same,
	persist,
	onFailure,
}: {
	items: ReadonlyArray<T>;
	apply: (shown: ReadonlyArray<T>, ...move: Move) => ReadonlyArray<T> | null;
	same: (a: ReadonlyArray<T>, b: ReadonlyArray<T>) => boolean;
	persist: (...move: Move) => Promise<void>;
	onFailure: () => void;
}): {
	shown: ReadonlyArray<T>;
	move: (...move: Move) => Promise<void>;
} {
	const [optimistic, setOptimistic] = useState<Optimistic<T> | null>(null);
	const showMoves =
		optimistic !== null &&
		(optimistic.settledOn === undefined || optimistic.settledOn === items);
	const shown = showMoves ? optimistic.shown : items;
	// The latest `items`, for the callbacks below, which outlive a render.
	const latest = useRef(items);
	latest.current = items;
	/** The last save in line: the next one starts after it. */
	const queue = useRef<Promise<void>>(Promise.resolve());
	const pending = useRef(0);
	/** Moved on by a failure: saves queued before it are dropped. */
	const generation = useRef(0);

	function move(...args: Move): Promise<void> {
		const next = apply(shown, ...args);
		if (next === null) return Promise.resolve();
		setOptimistic({ shown: next });
		pending.current++;
		const madeIn = generation.current;
		const save = queue.current.then(async () => {
			if (madeIn !== generation.current) return;
			try {
				await persist(...args);
			} catch {
				generation.current++;
				setOptimistic(null);
				onFailure();
			}
		});
		queue.current = save.finally(() => {
			pending.current--;
			if (pending.current > 0) return;
			const settledOn = latest.current;
			setOptimistic((current) =>
				current === null || same(current.shown, settledOn)
					? null
					: { ...current, settledOn },
			);
		});
		return queue.current;
	}

	return { shown, move };
}
