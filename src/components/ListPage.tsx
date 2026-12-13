import type { ReactNode } from "react";

/**
 * The frame of a list page (Boards, Templates, Settings): `title` as the h1
 * with an optional `action` beside it, then `children`, in a column centred
 * in the page and capped at a readable width. Its padding and h1 size match
 * a Board's header.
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
			{children}
		</div>
	);
}
