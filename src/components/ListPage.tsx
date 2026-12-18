import { type ReactNode, useId } from "react";

/**
 * The frame of a list page (Boards, Templates, Settings): `title` as the h1
 * with an optional `action` beside it, then `children`, in a column centred
 * in the page and capped at a readable width. Its padding and h1 size match
 * a Board's header. Children that are `ListSection`s get the same generous
 * gap between them on every list page.
 */
export function ListPage({
	title,
	action,
	children,
}: {
	title: string;
	action?: ReactNode;
	children: ReactNode;
}) {
	return (
		<div className="mx-auto w-full max-w-3xl px-4 pb-8 md:px-8 md:pb-16">
			<header className="flex items-center justify-between gap-4 py-6 md:py-8">
				<h1 className="min-w-0 font-bold text-2xl tracking-tight md:text-3xl">
					{title}
				</h1>
				{action}
			</header>
			<div className="flex flex-col gap-10">{children}</div>
		</div>
	);
}

/**
 * One titled group on a list page: `title` as an h2 with an optional
 * `description` under it, then `children`. Heading and description sit
 * tight; the content keeps a little more room from them.
 */
export function ListSection({
	title,
	description,
	children,
}: {
	title: string;
	description?: ReactNode;
	children: ReactNode;
}) {
	const headingId = useId();
	return (
		<section aria-labelledby={headingId}>
			<h2 id={headingId} className="font-semibold text-base">
				{title}
			</h2>
			{description && (
				<p className="mt-1 max-w-prose text-muted-foreground text-sm">
					{description}
				</p>
			)}
			<div className="mt-4">{children}</div>
		</section>
	);
}

/** A list of rows as one framed group, split by hairlines, not a stack of boxes. */
export const LIST_CLASSES = "divide-y overflow-hidden rounded-lg border";

/**
 * A row of a `LIST_CLASSES` list that links somewhere. Its focus ring is
 * drawn inside, so the list's rounded frame doesn't clip it.
 */
export const ROW_LINK_CLASSES =
	"flex items-center justify-between gap-4 px-4 py-3 outline-none transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset";

/** The dashed box an empty list shows in its place, with what to do next. */
export const EMPTY_CLASSES = "rounded-lg border border-dashed px-6 py-8";
