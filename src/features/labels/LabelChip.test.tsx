import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { LabelChip } from "./LabelChip";

// jsdom has no Tailwind CSS, so these read the classes the chip ends up with
// after cn() (tailwind-merge) has merged them: a size class written after a
// `leading-*` class silently drops it (#168).

/** The chip's line height in Tailwind spacing steps, or null if none survived. */
function lineHeightStep(chip: HTMLElement): string | null {
	for (const token of chip.className.split(/\s+/)) {
		const leading = /^leading-(\d+)$/.exec(token);
		if (leading) return leading[1];
		const sized = /^text-[a-z0-9]+\/(\d+)$/.exec(token);
		if (sized) return sized[1];
	}
	return null;
}

describe("LabelChip", () => {
	it("keeps a line height as tall as the chip, so the name sits centred", () => {
		render(<LabelChip label={{ name: "Weeds", color: "green" }} />);
		const chip = screen.getByText("Weeds");

		expect(chip.className).toMatch(/(^|\s)h-5(\s|$)/);
		expect(lineHeightStep(chip)).toBe("5");
	});

	it("keeps it when a caller adds classes", () => {
		render(
			<LabelChip label={{ name: "Weeds", color: "green" }} className="ml-1" />,
		);

		expect(lineHeightStep(screen.getByText("Weeds"))).toBe("5");
	});
});
