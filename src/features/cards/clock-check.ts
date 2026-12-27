/** How often a page left open looks at the clock. */
export const CHECK_EVERY_MS = 30_000;

/** Subscribes `check` to the clock, for `useSyncExternalStore`. */
export function onClockCheck(check: () => void) {
	const timer = setInterval(check, CHECK_EVERY_MS);
	return () => clearInterval(timer);
}
