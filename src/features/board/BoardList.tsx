import { Link } from "@tanstack/react-router";

import { NewBoardDialog, type TemplateChoice } from "./NewBoardDialog";
import { NoBoards } from "./NoBoards";
import type { Board } from "./schema";

/**
 * `/`: the User's Boards in the order given, each linking to its page, with
 * New to create one, blank or from one of `templates`. With none, it says
 * so and points to New.
 */
export function BoardList({
	boards,
	onCreate,
	templates,
}: {
	boards: ReadonlyArray<Pick<Board, "id" | "name">>;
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
								className="block rounded border bg-background px-4 py-3 hover:bg-muted"
							>
								{board.name}
							</Link>
						</li>
					))}
				</ul>
			)}
		</div>
	);
}
