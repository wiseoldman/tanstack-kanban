import { arrayMove } from "@dnd-kit/sortable";

/** `columns` with one moved, or null when it is missing or already there. */
export function withColumnMoved<T extends { id: string }>(
	columns: ReadonlyArray<T>,
	columnId: string,
	toIndex: number,
): ReadonlyArray<T> | null {
	const from = columns.findIndex((column) => column.id === columnId);
	if (from < 0 || from === toIndex) return null;
	return arrayMove([...columns], from, toIndex);
}

/**
 * Where a drop at `toIndex` among the `held` items, as they were when the
 * drag started, belongs among the `latest` ones: just above the same item as
 * before, or at the end when nothing that was below it is left.
 */
export function indexAmongLatest(
	held: ReadonlyArray<{ id: string }>,
	latest: ReadonlyArray<{ id: string }>,
	movedId: string,
	toIndex: number,
): number {
	const others = (items: typeof held) =>
		items.map((item) => item.id).filter((id) => id !== movedId);
	const latestIds = others(latest);
	const below = others(held)
		.slice(toIndex)
		.find((id) => latestIds.includes(id));
	return below === undefined ? latestIds.length : latestIds.indexOf(below);
}
