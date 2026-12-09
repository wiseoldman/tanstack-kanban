// Shared by the board view (ColumnList) and its read-only BoardPreview, so
// the two look alike. Whole class names, so Tailwind finds them here.

/** The Columns side by side, scrolling sideways when they don't fit. */
export const COLUMNS_CLASSES =
	"flex flex-1 items-start gap-4 overflow-x-auto px-4 pt-1 pb-4 md:px-8";

/** One Column's panel. */
export const COLUMN_CLASSES =
	"flex min-h-32 w-64 shrink-0 list-none flex-col rounded-lg border bg-muted/50 md:w-72";
