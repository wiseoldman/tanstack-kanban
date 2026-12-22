interface Placed {
	id: string;
	columnId: string;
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
