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

/**
 * The colour for a new Label: the first of LABEL_COLORS the Board doesn't
 * use yet, or round again once it uses them all.
 */
export function nextLabelColor(
	labels: ReadonlyArray<{ color: LabelColor }>,
): LabelColor {
	const unused = LABEL_COLORS.find(
		(color) => !labels.some((label) => label.color === color),
	);
	return unused ?? LABEL_COLORS[labels.length % LABEL_COLORS.length] ?? "teal";
}
