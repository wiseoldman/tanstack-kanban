import { arrayMove } from "@dnd-kit/sortable";
import { useRef, useState } from "react";

/** Moves shown before they are saved, and the Columns to replace them. */
interface Optimistic<T> {
	order: ReadonlyArray<T>;
	/**
	 * Set once every save is done: the `columns` the page held then. The
	 * moves stay on screen until `columns` changes from it, because the saved
	 * order can reach the page a render after the save resolves.
	 */
	settledOn?: ReadonlyArray<T>;
}

/**
 * The Board's Columns as the User sees them while moves are saved. A move
 * shows at once (optimistic), and `persist` saves the moves one at a time, in
 * the order they were made: each index is relative to the order the previous
 * move left, so the server must apply them in that order too.
 *
 * Once every save is done the hook shows `columns` again, as soon as it
 * holds the saved order, so the old order never flashes back. A failed save
 * shows `columns` straight away, rolling back that move and every move made
 * after it (they were made on top of it, and are dropped unsaved), and calls
 * `onFailure`.
 *
 * `persist` should save, then reload `columns`, and reject without
 * reloading.
 */
export function useColumnOrder<T extends { id: string }>(
	columns: ReadonlyArray<T>,
	persist: (columnId: string, toIndex: number) => Promise<void>,
	onFailure: () => void,
): {
	columns: ReadonlyArray<T>;
	move: (columnId: string, toIndex: number) => Promise<void>;
} {
	const [optimistic, setOptimistic] = useState<Optimistic<T> | null>(null);
	const showMoves =
		optimistic !== null &&
		(optimistic.settledOn === undefined || optimistic.settledOn === columns);
	const shown = showMoves ? optimistic.order : columns;
	// The latest `columns`, for the callbacks below, which outlive a render.
	const latest = useRef(columns);
	latest.current = columns;
	/** The last save in line: the next one starts after it. */
	const queue = useRef<Promise<void>>(Promise.resolve());
	const pending = useRef(0);
	/** Moved on by a failure: saves queued before it are dropped. */
	const generation = useRef(0);

	function move(columnId: string, toIndex: number): Promise<void> {
		const from = shown.findIndex((column) => column.id === columnId);
		if (from < 0 || from === toIndex) return Promise.resolve();
		setOptimistic({ order: arrayMove([...shown], from, toIndex) });
		pending.current++;
		const madeIn = generation.current;
		const save = queue.current.then(async () => {
			if (madeIn !== generation.current) return;
			try {
				await persist(columnId, toIndex);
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
				current === null || sameOrder(current.order, settledOn)
					? null
					: { ...current, settledOn },
			);
		});
		return queue.current;
	}

	return { columns: shown, move };
}

function sameOrder(
	a: ReadonlyArray<{ id: string }>,
	b: ReadonlyArray<{ id: string }>,
): boolean {
	return a.length === b.length && a.every((item, i) => item.id === b[i]?.id);
}
