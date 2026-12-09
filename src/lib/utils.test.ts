import { describe, expect, it } from "vitest";

import { cn } from "./utils";

describe("cn", () => {
	it("joins classes and drops falsy ones", () => {
		expect(cn("px-2", false, undefined, "py-1")).toBe("px-2 py-1");
	});

	it("lets a later Tailwind class override a conflicting earlier one", () => {
		expect(cn("px-2 text-sm", "px-4")).toBe("text-sm px-4");
	});
});
