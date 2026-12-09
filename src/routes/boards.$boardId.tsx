import { createFileRoute } from "@tanstack/react-router";
import { BoardNotFound, BoardPage } from "#/features/board/BoardPage";
import { getBoard } from "#/features/board/boards.functions";

export const Route = createFileRoute("/boards/$boardId")({
	// Null for a missing Board and for another User's alike. "Not found" is
	// this page's content, served with a 200, not a router 404.
	loader: ({ params }) => getBoard({ data: { boardId: params.boardId } }),
	head: ({ loaderData }) => ({
		meta: [
			{
				title: loaderData
					? `${loaderData.name} · TanStack Kanban`
					: "Board not found · TanStack Kanban",
			},
		],
	}),
	component: BoardRoute,
});

function BoardRoute() {
	const board = Route.useLoaderData();
	return board ? <BoardPage board={board} /> : <BoardNotFound />;
}
