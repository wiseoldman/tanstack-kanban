import { useSyncExternalStore } from "react";

import { toDay } from "#/features/cards/due-date";

/** How often a page left open looks at the clock, as `DueDate` does. */
const CHECK_EVERY_MS = 30_000;

function onClockCheck(check: () => void) {
	const timer = setInterval(check, CHECK_EVERY_MS);
	return () => clearInterval(timer);
}

/**
 * Today where the browser is, kept up to date while the page is open. Null on
 * the server and while hydrating: only the browser knows what day it is there.
 */
export function useToday(): string | null {
	return useSyncExternalStore(
		onClockCheck,
		() => toDay(new Date()),
		() => null,
	);
}
