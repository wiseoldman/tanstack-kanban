import { useOptimisticMoves } from "#/features/board/use-optimistic-moves";

interface Placed {
	id: string;
	columnId: string;
}

/**
 * The Board's Cards, Column by Column, as the User sees them while moves are
 * saved. `move` puts a Card at `toIndex` (from 0, clamped) among the Cards
 * of `columnId`, its own Column or another: it shows at once, saves in turn,
 * and rolls back with `onFailure` if its save fails (`useOptimisticMoves`
 * has the details).
 *
 * `persist` should save, then reload `cards`, and reject without reloading.
 */
export function useCardOrder<T extends Placed>(
	cards: ReadonlyArray<T>,
	persist: (cardId: string, columnId: string, toIndex: number) => Promise<void>,
	onFailure: () => void,
): {
	cards: ReadonlyArray<T>;
	move: (cardId: string, columnId: string, toIndex: number) => Promise<void>;
} {
	const { shown, move } = useOptimisticMoves({
		items: cards,
		apply: withCardMoved<T>,
		same: (a, b) =>
			a.length === b.length &&
			a.every(
				(card, i) => card.id === b[i]?.id && card.columnId === b[i]?.columnId,
			),
		persist,
		onFailure,
	});
	return { cards: shown, move };
}

/** `cards` with one moved, or null when it is missing or already there. */
export function withCardMoved<T extends Placed>(
	cards: ReadonlyArray<T>,
	cardId: string,
	columnId: string,
	toIndex: number,
): ReadonlyArray<T> | null {
	const card = cards.find((c) => c.id === cardId);
	if (!card) return null;
	const rest = cards.filter((c) => c.id !== cardId);
	const target = rest.filter((c) => c.columnId === columnId);
	const at = Math.max(0, Math.min(Math.trunc(toIndex) || 0, target.length));
	const from = cards
		.filter((c) => c.columnId === columnId)
		.findIndex((c) => c.id === cardId);
	if (card.columnId === columnId && from === at) return null;

	const moved = { ...card, columnId };
	const next = [...rest];
	const before = target[at];
	const last = target.at(-1);
	if (before) next.splice(next.indexOf(before), 0, moved);
	else if (last) next.splice(next.indexOf(last) + 1, 0, moved);
	else next.push(moved);
	return next;
}
