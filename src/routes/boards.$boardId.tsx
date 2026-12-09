import { createFileRoute, notFound, useRouter } from "@tanstack/react-router";

import {
	type BoardActions,
	BoardNotFound,
	BoardPage,
} from "#/features/board/BoardPage";
import {
	addColumnFn,
	deleteBoardFn,
	deleteColumnFn,
	getBoard,
	moveColumnFn,
	renameBoardFn,
	renameColumnFn,
} from "#/features/board/boards.functions";

export const Route = createFileRoute("/boards/$boardId")({
	loader: async ({ params }) => {
		const view = await getBoard({ data: { boardId: params.boardId } });
		// Another User's Board comes back null too, so it is a 404 just like a
		// missing one, never a 403 that would give away that it exists.
		if (!view) throw notFound();
		return view;
	},
	head: ({ loaderData }) => ({
		meta: [
			{
				title: loaderData
					? `${loaderData.board.name} · TanStack Kanban`
					: "Board not found · TanStack Kanban",
			},
		],
	}),
	component: BoardRoute,
	notFoundComponent: BoardNotFound,
});

function BoardRoute() {
	const { board, columns } = Route.useLoaderData();
	const router = useRouter();
	const boardId = board.id;

	// Each change saves, then reloads the page's data before it resolves.
	const reload = () => router.invalidate();
	const actions: BoardActions = {
		renameBoard: async (name) => {
			await renameBoardFn({ data: { boardId, name } });
			await reload();
		},
		deleteBoard: async () => {
			await deleteBoardFn({ data: { boardId } });
			await router.navigate({ to: "/" });
		},
		addColumn: async (name) => {
			await addColumnFn({ data: { boardId, name } });
			await reload();
		},
		renameColumn: async (columnId, name) => {
			await renameColumnFn({ data: { columnId, name } });
			await reload();
		},
		deleteColumn: async (columnId) => {
			await deleteColumnFn({ data: { columnId } });
			await reload();
		},
		moveColumn: async (columnId, toIndex) => {
			try {
				await moveColumnFn({ data: { columnId, toIndex } });
			} finally {
				// Reload after a failure too: the order on screen rolls back
				// to whatever the server holds now.
				await reload();
			}
		},
	};

	return <BoardPage board={board} columns={columns} actions={actions} />;
}
