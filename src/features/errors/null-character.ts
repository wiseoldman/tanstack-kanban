// Relative `.ts` imports, and safe for the browser: see planned-error.ts.
import { PlannedError } from "./planned-error.ts";

/** True when `text` has a null character (U+0000), which Postgres can't store. */
export function hasNullCharacter(text: string): boolean {
	return text.includes("\0");
}

/** Throws when `text` has a null character. `what` names it: "A Card title". */
export function refuseNullCharacter(text: string, what: string): void {
	if (hasNullCharacter(text)) {
		throw new PlannedError(`${what} can't contain a null character`);
	}
}
