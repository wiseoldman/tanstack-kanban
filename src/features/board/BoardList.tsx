import { Link } from "@tanstack/react-router";

import { NewBoardDialog, type TemplateChoice } from "./NewBoardDialog";
import { NoBoards } from "./NoBoards";
import type { BoardWithCardCount } from "./queries";

/**
 * `/`: the User's Boards in the order given, each linking to its page and
 * showing how many Cards it holds, with
 * New to create one, blank or from one of `templates`. With none, it says
 * so and points to New.
 */
export function BoardList({
	boards,
	onCreate,
	templates,
}: {
	boards: ReadonlyArray<Pick<BoardWithCardCount, "id" | "name" | "cardCount">>;
	onCreate: (name: string, templateId?: string) => Promise<void>;
	templates?: ReadonlyArray<TemplateChoice>;
}) {
	return (
		<div className="mx-auto w-full max-w-3xl px-4 py-8 md:py-16">
			<div className="flex items-center justify-between gap-4">
				<h1 className="font-bold text-3xl tracking-tight md:text-4xl">
					TanStack Kanban
				</h1>
				<NewBoardDialog onCreate={onCreate} templates={templates} />
			</div>
			{boards.length === 0 ? (
				<NoBoards />
			) : (
				<ul className="mt-6 space-y-2">
					{boards.map((board) => (
						<li key={board.id}>
							<Link
								to="/boards/$boardId"
								params={{ boardId: board.id }}
								className="flex items-center justify-between gap-4 rounded border bg-background px-4 py-3 hover:bg-muted"
							>
								<span className="min-w-0 truncate">{board.name}</span>{" "}
								<span className="shrink-0 text-muted-foreground text-sm tabular-nums">
									{describeCardCount(board.cardCount)}
								</span>
							</Link>
						</li>
					))}
				</ul>
			)}
		</div>
	);
}

/** "0 cards", "1 card", "12 cards". */
function describeCardCount(n: number): string {
	return `${n} ${n === 1 ? "card" : "cards"}`;
}
