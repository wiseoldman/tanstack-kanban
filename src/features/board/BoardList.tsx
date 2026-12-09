import { Link } from "@tanstack/react-router";

import { NewBoardDialog } from "./NewBoardDialog";
import { NoBoards } from "./NoBoards";
import type { Board } from "./schema";

/**
 * `/`: the User's Boards in the order given, each linking to its page, with
 * New to create one. With none, it says so and points to New.
 */
export function BoardList({
	boards,
	onCreate,
}: {
	boards: ReadonlyArray<Pick<Board, "id" | "name">>;
	onCreate: (name: string) => Promise<void>;
}) {
	return (
		<main className="mx-auto w-full max-w-3xl px-4 py-8 md:py-16">
			<div className="flex items-center justify-between gap-4">
				<h1 className="font-bold text-3xl tracking-tight md:text-4xl">
					TanStack Kanban
				</h1>
				<NewBoardDialog onCreate={onCreate} />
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
		</main>
	);
}
