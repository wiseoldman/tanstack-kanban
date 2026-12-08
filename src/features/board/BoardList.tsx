import { NoBoards } from "./NoBoards";
import type { Board } from "./schema";

/** The home page: every Board by name, or the "no Boards" page when there are none. */
export function BoardList({
	boards,
}: {
	boards: ReadonlyArray<Pick<Board, "id" | "name">>;
}) {
	if (boards.length === 0) return <NoBoards />;
	return (
		<main className="mx-auto max-w-3xl px-4 py-16">
			<h1 className="font-bold text-4xl tracking-tight">TanStack Kanban</h1>
			<ul className="mt-6 space-y-2">
				{boards.map((board) => (
					<li key={board.id} className="rounded border px-4 py-3">
						{board.name}
					</li>
				))}
			</ul>
		</main>
	);
}
