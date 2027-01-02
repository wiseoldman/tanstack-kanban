// Shared by the board view (ColumnList) and its read-only BoardPreview, so
// the two look alike. Whole class names, so Tailwind finds them here.

/**
 * Marks the root of a page that fills the screen instead of scrolling it:
 * the board view and the preview. The app shell (AppShell) sees it and takes
 * the screen's height, so the page's Columns can take the rest of it.
 * AppShell's `has-data-fills-screen:` classes name this attribute: rename
 * both together.
 */
export const FILLS_SCREEN = { "data-fills-screen": "" } as const;

/**
 * The Columns side by side, scrolling sideways when they don't fit, in the
 * height left under the page's header (`min-h-0`: as a flex item it would
 * otherwise grow to its tallest Column). Below tablet width each Column
 * snaps into place, its left edge level with the page's padding.
 */
export const COLUMNS_CLASSES =
	"flex min-h-0 flex-1 snap-x snap-mandatory scroll-px-4 items-start gap-4 overflow-x-auto px-4 pt-1 pb-4 md:snap-none md:scroll-px-0 md:px-8";

/**
 * One Column's panel, as tall as its Cards, up to the Columns list's height.
 * Below tablet width it takes most of the list's width, so part of the next
 * Column always shows.
 */
export const COLUMN_CLASSES =
	"flex max-h-full min-h-32 w-[85%] shrink-0 snap-start list-none flex-col rounded-lg border bg-muted/50 md:w-72";

/**
 * The part of a Column holding its Cards, between its header and its Add
 * card: it scrolls up and down when they don't fit. A Card's 2px focus ring
 * sticks out past it, so the list inside leaves room for it (CardList), and
 * `-my-0.5` takes that room back from the layout. No scroll anchoring: a
 * dropped Card moves in the markup, and the browser would scroll to keep the
 * Cards it passed where they were, leaving the dropped one out of sight.
 */
export const COLUMN_CARDS_CLASSES =
	"-my-0.5 min-h-0 overflow-y-auto [overflow-anchor:none]";
