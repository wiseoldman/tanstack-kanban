import { createFileRoute, notFound } from "@tanstack/react-router";
import { BoardNotFound, BoardPage } from "#/features/board/BoardPage";
import { getBoard } from "#/features/board/boards.functions";

export const Route = createFileRoute("/boards/$boardId")({
	loader: async ({ params }) => {
		const board = await getBoard({ data: { boardId: params.boardId } });
		// Another User's Board comes back null too, so it is a 404 just like a
		// missing one, never a 403 that would give away that it exists.
		if (!board) throw notFound();
		return board;
	},
	head: ({ loaderData }) => ({
		meta: [
			{
				title: loaderData
					? `${loaderData.name} · TanStack Kanban`
					: "Board not found · TanStack Kanban",
			},
		],
	}),
	component: () => <BoardPage board={Route.useLoaderData()} />,
	notFoundComponent: BoardNotFound,
});
