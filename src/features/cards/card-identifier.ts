// Finding a Card from the `?card=` search param, which holds its Card
// identifier (`MAL-12`, GLOSSARY.md) or, for older links and Template Cards,
// its id. Pure, so the board view and its tests share one rule. How an
// identifier is made stays in board-key.ts; this only reads it back.

import {
	BOARD_KEY_MAX_LENGTH,
	BOARD_KEY_MIN_LENGTH,
	cardIdentifier,
} from "#/features/board/board-key";

/** What `findCard` and `cardRef` need of a Card. */
type NamedCard = { id: string; identifier?: string | null };

const IDENTIFIER = new RegExp(
	`^([A-Z0-9]{${BOARD_KEY_MIN_LENGTH},${BOARD_KEY_MAX_LENGTH}})-([1-9][0-9]*)$`,
);

/**
 * The Board key and Card number in `text`, like `MAL-12`, ignoring case and
 * surrounding spaces; null when it isn't a Card identifier.
 */
export function parseCardIdentifier(
	text: string,
): { key: string; number: number } | null {
	const match = IDENTIFIER.exec(text.trim().toUpperCase());
	if (!match) return null;
	const [, key = "", number = ""] = match;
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
	const byId = cards.find((card) => card.id === ref);
	if (byId) return byId;
	const parsed = parseCardIdentifier(ref);
	if (!parsed) return undefined;
	const wanted = cardIdentifier(parsed.key, parsed.number);
	return cards.find((card) => card.identifier === wanted);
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
 * The full link to the Card `identifier` on the Board at `pageUrl`: the same
 * page with only `?card=` set, so the Label filter and hash aren't shared.
 */
export function cardLink(pageUrl: string, identifier: string): string {
	const url = new URL(pageUrl);
	url.search = new URLSearchParams({ card: identifier }).toString();
	url.hash = "";
	return url.toString();
}
