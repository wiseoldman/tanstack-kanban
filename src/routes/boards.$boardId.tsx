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

	/**
	 * Saves, then reloads the page's data before resolving. A failed save
	 * rejects at once, so a moved Column rolls back without waiting, and
	 * reloads in the background in case the server changed anyway.
	 */
	async function saved(save: Promise<unknown>) {
		try {
			await save;
		} catch (error) {
			void router.invalidate();
			throw error;
		}
		await router.invalidate();
	}

	const actions: BoardActions = {
		renameBoard: (name) => saved(renameBoardFn({ data: { boardId, name } })),
		deleteBoard: async () => {
			await deleteBoardFn({ data: { boardId } });
			await router.navigate({ to: "/" });
		},
		addColumn: (name) => saved(addColumnFn({ data: { boardId, name } })),
		renameColumn: (columnId, name) =>
			saved(renameColumnFn({ data: { columnId, name } })),
		deleteColumn: (columnId) => saved(deleteColumnFn({ data: { columnId } })),
		moveColumn: (columnId, toIndex) =>
			saved(moveColumnFn({ data: { columnId, toIndex } })),
	};

	return <BoardPage board={board} columns={columns} actions={actions} />;
}
