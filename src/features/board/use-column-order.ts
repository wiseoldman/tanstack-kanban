import { arrayMove } from "@dnd-kit/sortable";
import { useRef, useState } from "react";

/**
 * The Board's Columns as the User sees them while moves are saved. A move
 * shows at once (optimistic) while `persist` saves it. Once every pending
 * save is done the hook shows `columns` again, which by then is the saved
 * order. A failed save shows `columns` straight away, rolling the move back,
 * and calls `onFailure`.
 *
 * `persist` should resolve only once `columns` holds the saved order, e.g.
 * after the route's loader has run again.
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
	const pending = useRef(0);
	const shown = optimistic ?? columns;

	async function move(columnId: string, toIndex: number) {
		const from = shown.findIndex((column) => column.id === columnId);
		if (from < 0 || from === toIndex) return;
		setOptimistic(arrayMove([...shown], from, toIndex));
		pending.current++;
		try {
			await persist(columnId, toIndex);
			pending.current--;
			if (pending.current === 0) setOptimistic(null);
		} catch {
			pending.current--;
			setOptimistic(null);
			onFailure();
		}
	}

	return { columns: shown, move };
}
