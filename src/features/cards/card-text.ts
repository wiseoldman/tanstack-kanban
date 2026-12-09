// Kept apart from queries.ts so the browser can use it without pulling in
// database code.

/** The longest a Card's title may be, after trimming. */
export const CARD_TITLE_MAX_LENGTH = 200;

/** The longest a Card's description may be. */
export const CARD_DESCRIPTION_MAX_LENGTH = 10_000;
