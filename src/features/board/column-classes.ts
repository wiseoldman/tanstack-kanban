// Shared by the board view (ColumnList) and its read-only BoardPreview, so
// the two look alike. Whole class names, so Tailwind finds them here.

/**
 * The Columns side by side, scrolling sideways when they don't fit. Below
 * tablet width each Column snaps into place, its left edge level with the
 * page's padding.
 */
export const COLUMNS_CLASSES =
	"flex flex-1 snap-x snap-mandatory scroll-px-4 items-start gap-4 overflow-x-auto px-4 pt-1 pb-4 md:snap-none md:scroll-px-0 md:px-8";

/**
 * One Column's panel. Below tablet width it takes most of the list's width,
 * so part of the next Column always shows.
 */
export const COLUMN_CLASSES =
	"flex min-h-32 w-[85%] shrink-0 snap-start list-none flex-col rounded-lg border bg-muted/50 md:w-72";
