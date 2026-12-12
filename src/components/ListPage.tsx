import type { ReactNode } from "react";

/**
 * The frame of a list page (Boards, Templates, Settings): `title` as the h1
 * with an optional `action` beside it, then `children`. Its padding and h1
 * match a Board's header, text inset included (the Board's name sits in a
 * px-1 rename button), so the title stays put when a Board opens. Rows are
 * capped at a readable width instead of being centred.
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
		<div className="w-full max-w-3xl px-4 pb-8 md:px-8 md:pb-16">
			<header className="flex items-center justify-between gap-4 py-6 md:py-8">
				<h1 className="min-w-0 px-1 font-bold text-2xl tracking-tight md:text-3xl">
					{title}
				</h1>
				{action}
			</header>
			{children}
		</div>
	);
}
