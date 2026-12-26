// Imported by the queries, which the seed script loads with plain Node, so
// this file imports nothing and uses no syntax Node can't strip.

/**
 * An error the app throws on purpose, with a message written for the User. A
 * server function sends it to the browser as it is; any other error's message
 * stays on the server (hide-unexpected.ts). So never put anything in it that
 * the caller may not see.
 */
export class PlannedError extends Error {
	override name = "PlannedError";
}

/**
 * True when `text` has a null character (U+0000), which Postgres can't store:
 * names, titles and descriptions refuse it before it gets there.
 */
export function hasNullCharacter(text: string): boolean {
	return text.includes("\0");
}
