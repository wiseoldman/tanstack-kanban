import { type RefObject, useLayoutEffect, useState } from "react";

// The month grid's sizes in rem, so they follow the browser's text size. A
// day is its number (h-6), then lines of a Card each (h-6 and a 2px gap).
const NUMBER_REM = 1.5;
const LINE_REM = 1.625;

/** Fewer than this never happens: the weeks scroll instead. */
const FEWEST_LINES = 2;

/** The least height of a week: room for `FEWEST_LINES`. */
export const WEEK_MIN_HEIGHT = `${NUMBER_REM + FEWEST_LINES * LINE_REM}rem`;

/**
 * How many lines fit in a day of the month grid `ref`, whose `weeks` rows
 * share its height. Until it has been measured (on the server), the fewest.
 */
export function useLinesThatFit(
	ref: RefObject<HTMLElement | null>,
	weeks: number,
): number {
	const [lines, setLines] = useState(FEWEST_LINES);

	useLayoutEffect(() => {
		const grid = ref.current;
		if (!grid || typeof ResizeObserver === "undefined") return;
		const measure = () => {
			// On a phone the grid isn't shown and has no height.
			if (grid.clientHeight === 0) return;
			const rem = Number.parseFloat(
				getComputedStyle(document.documentElement).fontSize,
			);
			const week = grid.clientHeight / weeks / rem;
			setLines(
				Math.max(FEWEST_LINES, Math.floor((week - NUMBER_REM) / LINE_REM)),
			);
		};
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(grid);
		return () => observer.disconnect();
	}, [ref, weeks]);

	return lines;
}
