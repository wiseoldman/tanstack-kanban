// The board view's Label filter: which Labels are chosen, kept in the URL as
// `?labels=<id>,<id>`, and which Cards that leaves on the board.

/** The ids in `?labels=`, in order and without repeats: [] for anything else. */
export function parseLabelFilter(raw: unknown): string[] {
	if (typeof raw !== "string") return [];
	const ids = raw
		.split(",")
		.map((id) => id.trim())
		.filter(Boolean);
	return [...new Set(ids)];
}

/** The value for `?labels=`, or undefined to leave it out. */
export function serializeLabelFilter(
	ids: ReadonlyArray<string>,
): string | undefined {
	return ids.length > 0 ? ids.join(",") : undefined;
}

/** The chosen ids that are the Board's Labels: an unknown one is ignored. */
export function activeFilter(
	chosen: ReadonlyArray<string>,
	labels: ReadonlyArray<{ id: string }>,
): string[] {
	return chosen.filter((id) => labels.some((label) => label.id === id));
}

/**
 * The Cards that carry any of the chosen Labels, in order; every Card when
 * none is chosen.
 */
export function filterCards<T extends { labelIds: ReadonlyArray<string> }>(
	cards: ReadonlyArray<T>,
	chosen: ReadonlyArray<string>,
): ReadonlyArray<T> {
	if (chosen.length === 0) return cards;
	return cards.filter((card) =>
		card.labelIds.some((id) => chosen.includes(id)),
	);
}

/**
 * A Card dropped at `toIndex` among the `shown` Cards of `columnId` goes to
 * this index among all of that Column's Cards: just below the shown Card
 * above it, or just above the shown Card below it, or at the bottom when the
 * Column shows no other Card. Hidden Cards keep their places.
 */
export function unfilteredIndex(
	all: ReadonlyArray<{ id: string; columnId: string }>,
	shown: ReadonlyArray<{ id: string; columnId: string }>,
	cardId: string,
	columnId: string,
	toIndex: number,
): number {
	const inColumn = (cards: typeof all) =>
		cards.filter((card) => card.columnId === columnId && card.id !== cardId);
	const rest = inColumn(all);
	const visible = inColumn(shown);
	const above = visible[toIndex - 1];
	if (above) return rest.findIndex((card) => card.id === above.id) + 1;
	const below = visible[toIndex];
	if (below) return rest.findIndex((card) => card.id === below.id);
	return rest.length;
}
