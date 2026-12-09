// Fractional positions: each Column's position is a string key, and the order
// of a Board's Columns is the byte order of their keys. A move gives the
// moved Column a key between its new neighbours' keys, so it writes that one
// row and no other.
//
// Keys are base-36 fractions after an implied "0.": "i" is 0.5 and "0i" is
// 0.0138… Between any two keys there is always another, at worst one digit
// longer. Postgres must compare them byte by byte (`COLLATE "C"`), never by a
// locale's rules.

const DIGITS = "0123456789abcdefghijklmnopqrstuvwxyz";
const ZERO = "0";

/**
 * A key that sorts after `before` and before `after`. `null` means no
 * neighbour on that side: the start or the end of the list. Throws when
 * `before` is not less than `after`, or a key isn't one this made.
 */
export function keyBetween(
	before: string | null,
	after: string | null,
): string {
	for (const key of [before, after]) {
		if (key !== null && !isKey(key)) throw new Error(`Not a position: ${key}`);
	}
	if (before !== null && after !== null && before >= after) {
		throw new Error(`Position ${before} is not before ${after}`);
	}
	return midpoint(before ?? "", after);
}

function isKey(key: string): boolean {
	return (
		key.length > 0 &&
		!key.endsWith(ZERO) &&
		[...key].every((digit) => DIGITS.includes(digit))
	);
}

/** Between the fractions `a` ("" is 0) and `b` (null is 1). */
function midpoint(a: string, b: string | null): string {
	if (b !== null) {
		// Skip the digits the two share, reading a missing digit of `a` as 0.
		let n = 0;
		while ((a[n] ?? ZERO) === b[n]) n++;
		if (n > 0) return b.slice(0, n) + midpoint(a.slice(n), b.slice(n));
	}
	const digitA = a ? DIGITS.indexOf(a[0] as string) : 0;
	const digitB = b !== null ? DIGITS.indexOf(b[0] as string) : DIGITS.length;
	if (digitB - digitA > 1) {
		return DIGITS[Math.round((digitA + digitB) / 2)] as string;
	}
	// Adjacent first digits: `b` cut to its first digit is between them if
	// `b` has more digits; otherwise keep `a`'s digit and go one deeper.
	if (b !== null && b.length > 1) return b.slice(0, 1);
	return DIGITS[digitA] + midpoint(a.slice(1), null);
}
