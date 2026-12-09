import { arrayMove } from "@dnd-kit/sortable";

import { useOptimisticMoves } from "./use-optimistic-moves";

/**
 * The Board's Columns as the User sees them while moves are saved: a move
 * shows at once, saves in turn, and rolls back with `onFailure` if its save
 * fails (`useOptimisticMoves` has the details).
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
	const { shown, move } = useOptimisticMoves({
		items: columns,
		apply: (current: ReadonlyArray<T>, columnId: string, toIndex: number) => {
			const from = current.findIndex((column) => column.id === columnId);
			if (from < 0 || from === toIndex) return null;
			return arrayMove([...current], from, toIndex);
		},
		same: (a, b) =>
			a.length === b.length && a.every((item, i) => item.id === b[i]?.id),
		persist,
		onFailure,
	});
	return { columns: shown, move };
}
