import { arrayMove } from "@dnd-kit/sortable";
import { useRef, useState } from "react";

/**
 * The Board's Columns as the User sees them while moves are saved. A move
 * shows at once (optimistic), and `persist` saves the moves one at a time, in
 * the order they were made: each index is relative to the order the previous
 * move left, so the server must apply them in that order too.
 *
 * Once every save is done the hook shows `columns` again, which by then is
 * the saved order. A failed save shows `columns` straight away, rolling back
 * that move and every move made after it (they were made on top of it, and
 * are dropped unsaved), and calls `onFailure`.
 *
 * `persist` should resolve only once `columns` holds the saved order, e.g.
 * after the route's loader has run again, and reject without reloading.
 */
export function useColumnOrder<T extends { id: string }>(
	columns: ReadonlyArray<T>,
	persist: (columnId: string, toIndex: number) => Promise<void>,
	onFailure: () => void,
): {
	columns: ReadonlyArray<T>;
	move: (columnId: string, toIndex: number) => Promise<void>;
} {
	const [optimistic, setOptimistic] = useState<ReadonlyArray<T> | null>(null);
	const shown = optimistic ?? columns;
	/** The last save in line: the next one starts after it. */
	const queue = useRef<Promise<void>>(Promise.resolve());
	const pending = useRef(0);
	/** Moved on by a failure: saves queued before it are dropped. */
	const generation = useRef(0);

	function move(columnId: string, toIndex: number): Promise<void> {
		const from = shown.findIndex((column) => column.id === columnId);
		if (from < 0 || from === toIndex) return Promise.resolve();
		setOptimistic(arrayMove([...shown], from, toIndex));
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
			if (pending.current === 0) setOptimistic(null);
		});
		return queue.current;
	}

	return { columns: shown, move };
}
