// A Board key and a Card identifier (GLOSSARY.md). Pure, so the rules have
// one home. The migration that backfilled keys (drizzle/0010) spells the same
// rules out in SQL; change both together.

/** The shortest and longest a Board key may be. */
export const BOARD_KEY_MIN_LENGTH = 2;
export const BOARD_KEY_MAX_LENGTH = 5;

/** What a name with too few usable characters falls back to, plus a digit. */
const FALLBACK = "B";

/**
 * The key a new Board named `name` gets, given the keys the User's other
 * Boards already have (archived ones too): the first letter of each word,
 * or the first three letters of a one-word name, in A-Z and 0-9 only and at
 * most 5 long. Accents are dropped (é is E); other letters, like Cyrillic,
 * are skipped. A name with fewer than 2 usable characters gets `B1`. A
 * taken key gets a digit (`MAL2`, `MAL3`, …), shortened to stay within 5.
 */
export function boardKey(name: string, taken: Iterable<string>): string {
	const used = new Set([...taken].map((key) => key.toUpperCase()));
	const base = baseKey(name);
	if (base.length >= BOARD_KEY_MIN_LENGTH && !used.has(base)) return base;
	const stem = base.length >= BOARD_KEY_MIN_LENGTH ? base : FALLBACK;
	for (let n = stem === FALLBACK ? 1 : 2; ; n++) {
		const suffix = String(n);
		const key = stem.slice(0, BOARD_KEY_MAX_LENGTH - suffix.length) + suffix;
		if (!used.has(key)) return key;
	}
}

/** The key before any clash: may be shorter than 2 when the name has too few usable characters. */
function baseKey(name: string): string {
	const words = name
		.normalize("NFKD")
		// Combining accents (U+0300–U+036F), which NFKD split off their letters.
		.replace(/[\u0300-\u036f]/g, "")
		.split(/[^A-Za-z0-9]+/)
		.filter(Boolean)
		.map((word) => word.toUpperCase());
	const [only] = words;
	const key =
		words.length === 1 && only
			? only.slice(0, 3)
			: words.map((word) => word[0]).join("");
	return key.slice(0, BOARD_KEY_MAX_LENGTH);
}

/**
 * A key as typed, the way it is stored: trimmed and uppercased. `i` becomes
 * `I`; `é` becomes `É`, which `isBoardKey` then refuses.
 */
export function normalizeBoardKey(raw: string): string {
	return raw.trim().toUpperCase();
}

/** True for a key made of BOARD_KEY_MIN_LENGTH to BOARD_KEY_MAX_LENGTH of A-Z and 0-9. */
export function isBoardKey(key: string): boolean {
	return (
		key.length >= BOARD_KEY_MIN_LENGTH &&
		key.length <= BOARD_KEY_MAX_LENGTH &&
		/^[A-Z0-9]+$/.test(key)
	);
}

/** A Card's identifier, like `MAL-12`, or null while its Board has no key or it has no number. */
export function cardIdentifier(
	key: string | null,
	number: number | null,
): string | null {
	return key !== null && number !== null ? `${key}-${number}` : null;
}
