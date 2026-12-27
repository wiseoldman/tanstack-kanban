// Finding a Card from its page's address or the `?card=` search param, which
// holds its Card identifier (`MAL-12`, GLOSSARY.md) or, for older links and Template Cards,
// its id. Pure, so the board view and its tests share one rule. How an
// identifier is made stays in board-key.ts; this only reads it back.

import { cardIdentifier, isBoardKey } from "#/features/board/board-key";

/** What `findCard` and `cardRef` need of a Card. */
type NamedCard = { id: string; identifier?: string | null };

/**
 * The Board key and Card number in `text`, like `MAL-12`, ignoring case and
 * surrounding spaces; null when it isn't a Card identifier.
 */
export function parseCardIdentifier(
	text: string,
): { key: string; number: number } | null {
	const [key = "", number = "", ...rest] = text.trim().toUpperCase().split("-");
	if (rest.length > 0 || !isBoardKey(key) || !/^[1-9][0-9]*$/.test(number)) {
		return null;
	}
	return { key, number: Number(number) };
}

/**
 * The Card that `ref` names, by id or by Card identifier (any case), or
 * undefined when none does.
 */
export function findCard<T extends NamedCard>(
	cards: ReadonlyArray<T>,
	ref: string | undefined,
): T | undefined {
	if (!ref) return undefined;
	return (
		cards.find((card) => card.id === ref) ?? findCardByIdentifier(cards, ref)
	);
}

/**
 * What `?card=` holds for the Card `cardId` among `cards`: its identifier,
 * or its id when it has none (a Template's) or isn't there.
 */
export function cardRef(
	cards: ReadonlyArray<NamedCard>,
	cardId: string,
): string {
	return cards.find((card) => card.id === cardId)?.identifier ?? cardId;
}

/**
 * The Card whose Card identifier is `text` (any case), or undefined when
 * there is none. Never by id: that only opens a Card in the dialog.
 */
export function findCardByIdentifier<T extends NamedCard>(
	cards: ReadonlyArray<T>,
	text: string,
): T | undefined {
	const parsed = parseCardIdentifier(text);
	if (!parsed) return undefined;
	const wanted = cardIdentifier(parsed.key, parsed.number);
	return cards.find((card) => card.identifier === wanted);
}

/**
 * The full link to the page of the Card `identifier` on the Board `boardId`,
 * at the site `origin`: its route is `routes/boards.$boardId_.cards.$card.tsx`.
 */
export function cardLink(
	origin: string,
	boardId: string,
	identifier: string,
): string {
	return new URL(`/boards/${boardId}/cards/${identifier}`, origin).toString();
}
