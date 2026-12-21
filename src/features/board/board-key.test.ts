import { describe, expect, it } from "vitest";

import { boardKey, cardIdentifier } from "./board-key";

describe("boardKey", () => {
	it("takes the first letter of each word of a multi-word name", () => {
		expect(boardKey("Mobile app launch", [])).toBe("MAL");
		expect(boardKey("Kitchen renovation", [])).toBe("KR");
	});

	it("takes the first three letters of a one-word name", () => {
		expect(boardKey("Groceries", [])).toBe("GRO");
		expect(boardKey("garden", [])).toBe("GAR");
	});

	it("keeps a short one-word name whole", () => {
		expect(boardKey("Ux", [])).toBe("UX");
	});

	it("keeps digits", () => {
		expect(boardKey("Q4 roadmap", [])).toBe("QR");
		expect(boardKey("2026", [])).toBe("202");
	});

	it("treats punctuation as a gap between words", () => {
		expect(boardKey("Front-end / back-end", [])).toBe("FEBE");
		expect(boardKey("  ...hello!!  ", [])).toBe("HEL");
	});

	it("keeps the base letter of an accented one", () => {
		expect(boardKey("Été à Paris", [])).toBe("EAP");
		expect(boardKey("Café", [])).toBe("CAF");
	});

	it("is at most 5 characters", () => {
		expect(boardKey("one two three four five six seven", [])).toBe("OTTFF");
	});

	it("falls back to B1 for a name with fewer than 2 usable characters", () => {
		expect(boardKey("Покупки", [])).toBe("B1");
		expect(boardKey("日本の旅", [])).toBe("B1");
		expect(boardKey("X", [])).toBe("B1");
		expect(boardKey("🎉 ✨", [])).toBe("B1");
	});

	it("adds a digit when the key is taken", () => {
		expect(boardKey("Mobile app launch", ["MAL"])).toBe("MAL2");
		expect(boardKey("Mobile app launch", ["MAL", "MAL2"])).toBe("MAL3");
	});

	it("only clashes with the same key, not one that starts with it", () => {
		expect(boardKey("Mobile app launch", ["MAL2", "MALX"])).toBe("MAL");
	});

	it("shortens the key to fit a suffix within 5 characters", () => {
		expect(boardKey("one two three four five", ["OTTFF"])).toBe("OTTF2");
		const taken = ["OTTFF", ...[2, 3, 4, 5, 6, 7, 8, 9].map((n) => `OTTF${n}`)];
		expect(boardKey("one two three four five", taken)).toBe("OTT10");
	});

	it("counts up from the fallback when it is taken", () => {
		expect(boardKey("Покупки", ["B1"])).toBe("B2");
		expect(boardKey("Покупки", ["B1", "B2"])).toBe("B3");
	});

	it("compares taken keys ignoring case", () => {
		expect(boardKey("Groceries", ["gro"])).toBe("GRO2");
	});
});

describe("cardIdentifier", () => {
	it("joins the Board key and the Card number with a dash", () => {
		expect(cardIdentifier("MAL", 12)).toBe("MAL-12");
	});

	it("is null when either part is missing", () => {
		expect(cardIdentifier(null, 3)).toBeNull();
		expect(cardIdentifier("MAL", null)).toBeNull();
	});
});
