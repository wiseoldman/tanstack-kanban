// Kept apart from queries.ts so the browser can use it without pulling in
// database code.

/** The longest a Board's name may be, after trimming. */
export const BOARD_NAME_MAX_LENGTH = 40;

/** The longest a Column's name may be, after trimming. */
export const COLUMN_NAME_MAX_LENGTH = 40;
