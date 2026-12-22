/** `cards` with a Label put on one or taken off, or null when it already is. */
export function withLabelTicked<
	T extends { id: string; labelIds: ReadonlyArray<string> },
>(
	cards: ReadonlyArray<T>,
	cardId: string,
	labelId: string,
	on: boolean,
): ReadonlyArray<T> | null {
	const card = cards.find((c) => c.id === cardId);
	if (!card || card.labelIds.includes(labelId) === on) return null;
	const labelIds = on
		? [...card.labelIds, labelId]
		: card.labelIds.filter((id) => id !== labelId);
	return cards.map((c) => (c === card ? { ...card, labelIds } : c));
}
