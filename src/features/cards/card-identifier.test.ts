import { describe, expect, it } from "vitest";

import {
	cardLink,
	cardRef,
	findCard,
	findCardByIdentifier,
	parseCardIdentifier,
} from "./card-identifier";

describe("parseCardIdentifier", () => {
	it("reads a Board key and a Card number", () => {
		expect(parseCardIdentifier("MAL-12")).toEqual({ key: "MAL", number: 12 });
	});

	it("ignores case and surrounding spaces", () => {
		expect(parseCardIdentifier(" mal-12 ")).toEqual({
			key: "MAL",
			number: 12,
		});
		expect(parseCardIdentifier("Mal2-3")).toEqual({ key: "MAL2", number: 3 });
	});

	it.each([
		"",
		"MAL",
		"MAL-",
		"-12",
		"M-1",
		"TOOLONG-1",
		"MAL-0",
		"MAL-01",
		"MAL-1.5",
		"MAL--1",
		"MA L-1",
		"5f0c8a7e-3b1d-4c2e-9a6f-0d1e2f3a4b5c",
	])("refuses %j", (text) => {
		expect(parseCardIdentifier(text)).toBeNull();
	});
});

const cards = [
	{ id: "5f0c8a7e-3b1d-4c2e-9a6f-0d1e2f3a4b5c", identifier: "MAL-1" },
	{ id: "a1b2c3d4-0000-4000-8000-000000000012", identifier: "MAL-12" },
	{ id: "template-card", identifier: null },
];

describe("findCard", () => {
	it("finds a Card by its identifier, ignoring case", () => {
		expect(findCard(cards, "MAL-12")).toBe(cards[1]);
		expect(findCard(cards, "mal-12")).toBe(cards[1]);
	});

	it("still finds a Card by its id", () => {
		expect(findCard(cards, "5f0c8a7e-3b1d-4c2e-9a6f-0d1e2f3a4b5c")).toBe(
			cards[0],
		);
		expect(findCard(cards, "template-card")).toBe(cards[2]);
	});

	it("finds nothing for an unknown identifier or id, or none at all", () => {
		expect(findCard(cards, "MAL-3")).toBeUndefined();
		expect(findCard(cards, "OPS-1")).toBeUndefined();
		expect(findCard(cards, "no-such-id")).toBeUndefined();
		expect(findCard(cards, undefined)).toBeUndefined();
	});
});

describe("cardRef", () => {
	it("names a Card by its identifier, or by its id when it has none or isn't there", () => {
		expect(cardRef(cards, "a1b2c3d4-0000-4000-8000-000000000012")).toBe(
			"MAL-12",
		);
		expect(cardRef(cards, "template-card")).toBe("template-card");
		expect(cardRef(cards, "gone")).toBe("gone");
	});
});

describe("findCardByIdentifier", () => {
	it("finds a Card by its identifier in any case, never by its id", () => {
		expect(findCardByIdentifier(cards, "mal-12")).toBe(cards[1]);
		expect(findCardByIdentifier(cards, "MAL-3")).toBeUndefined();
		expect(findCardByIdentifier(cards, "template-card")).toBeUndefined();
	});
});

describe("cardLink", () => {
	it("is the address of the Card's page", () => {
		expect(cardLink("https://kanban.example", "b1", "MAL-12")).toBe(
			"https://kanban.example/boards/b1/cards/MAL-12",
		);
	});
});
