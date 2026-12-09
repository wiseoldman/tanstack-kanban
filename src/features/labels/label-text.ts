// Kept apart from queries.ts so the browser can use it without pulling in
// database code.

/** The longest a Label's name may be, after trimming. */
export const LABEL_NAME_MAX_LENGTH = 40;

/** The fixed colours a Label can have, in the order pickers show them. */
export const LABEL_COLORS = [
	"teal",
	"green",
	"blue",
	"purple",
	"yellow",
	"orange",
	"red",
	"pink",
] as const;

export type LabelColor = (typeof LABEL_COLORS)[number];

export function isLabelColor(value: unknown): value is LabelColor {
	return (LABEL_COLORS as ReadonlyArray<unknown>).includes(value);
}
