import { describe, expect, it } from "vitest";

import { keyBetween } from "./position";

// Byte order, the order Postgres sorts them in with `COLLATE "C"`.
const sorted = (keys: string[]) =>
	[...keys].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

describe("keyBetween", () => {
	it("gives a first key with no neighbours", () => {
		expect(keyBetween(null, null)).toBe("i");
	});

	it("puts a key after the last one, and before the first", () => {
		expect(keyBetween("i", null) > "i").toBe(true);
		expect(keyBetween(null, "i") < "i").toBe(true);
	});

	it("puts a key strictly between two neighbours, even adjacent ones", () => {
		for (const [a, b] of [
			["a", "b"],
			["i", "r"],
			["a", "a1"],
			["az", "b"],
			["y", "yzzz1"],
		] as const) {
			const key = keyBetween(a, b);
			expect(key > a && key < b, `${a} < ${key} < ${b}`).toBe(true);
		}
	});

	it("keeps the order when appending, prepending and inserting many times", () => {
		const keys = ["i"];
		for (let i = 0; i < 50; i++)
			keys.push(keyBetween(keys.at(-1) ?? null, null));
		for (let i = 0; i < 50; i++)
			keys.unshift(keyBetween(null, keys[0] ?? null));
		// Always between the first two: the worst case for key length.
		for (let i = 0; i < 50; i++) {
			keys.splice(1, 0, keyBetween(keys[0] ?? null, keys[1] ?? null));
		}

		expect(new Set(keys).size).toBe(keys.length);
		// Every insert landed where it was meant to, so the order is unchanged.
		expect(sorted(keys)).toEqual(keys);
	});

	it("refuses neighbours that are not in order", () => {
		expect(() => keyBetween("b", "a")).toThrow();
		expect(() => keyBetween("b", "b")).toThrow();
	});
});
