import { Link } from "@tanstack/react-router";

import { ListPage } from "#/components/ListPage";

import { NewBoardDialog, type TemplateChoice } from "./NewBoardDialog";
import { NoBoards } from "./NoBoards";
import type { BoardWithCardCount } from "./queries";

/**
 * `/`: the User's Boards in the order given, each linking to its page and
 * showing how many Cards it holds, with
 * New to create one, blank or from one of `templates`. With none, the
 * empty state says so and carries the only New board button.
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
		<ListPage
			title="Boards"
			action={
				boards.length > 0 && (
					<NewBoardDialog onCreate={onCreate} templates={templates} />
				)
			}
		>
			{boards.length === 0 ? (
				<NoBoards onCreate={onCreate} templates={templates} />
			) : (
				<ul className="space-y-2">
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
		</ListPage>
	);
}

/** "0 cards", "1 card", "12 cards". */
function describeCardCount(n: number): string {
	return `${n} ${n === 1 ? "card" : "cards"}`;
}
