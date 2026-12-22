import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, notFound, useRouter } from "@tanstack/react-router";

import { BoardNotFound } from "#/features/board/BoardPage";
import { BoardView, validateBoardSearch } from "#/features/board/BoardView";
import { refreshBoardLists } from "#/features/board/board-queries";
import {
	archiveBoardFn,
	changeBoardKeyFn,
	deleteBoardFn,
	getBoard,
	renameBoardFn,
	unarchiveBoardFn,
} from "#/features/board/boards.functions";
import { refreshTemplateList } from "#/features/templates/template-queries";
import { makeTemplateFn } from "#/features/templates/templates.functions";

export const Route = createFileRoute("/boards/$boardId")({
	validateSearch: validateBoardSearch,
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
	const { board, columns, cards, labels } = Route.useLoaderData();
	const navigate = Route.useNavigate();
	const router = useRouter();
	const queryClient = useQueryClient();
	const boardId = board.id;

	/** Make template opens the new Template. */
	async function makeTemplate(name: string) {
		const template = await makeTemplateFn({ data: { boardId, name } });
		await refreshTemplateList(queryClient);
		await router.navigate({
			to: "/templates/$templateId",
			params: { templateId: template.id },
		});
	}

	/** Archive board takes the User back to the Boards page. */
	async function archive() {
		await archiveBoardFn({ data: { boardId } });
		await refreshBoardLists(queryClient);
		await router.navigate({ to: "/" });
	}

	return (
		<BoardView
			kind="board"
			holder={{ boardId }}
			name={board.name}
			columns={columns}
			cards={cards}
			labels={labels}
			search={Route.useSearch()}
			onSearch={(update, replace) =>
				void navigate({ search: update, replace, resetScroll: false })
			}
			rename={(name) => renameBoardFn({ data: { boardId, name } })}
			remove={() => deleteBoardFn({ data: { boardId } })}
			afterDelete={() => router.navigate({ to: "/" })}
			makeTemplate={makeTemplate}
			// An archived Board offers Unarchive instead of Archive, and stays
			// open when unarchived.
			archive={board.archivedAt ? undefined : archive}
			archived={board.archivedAt !== null}
			unarchive={
				board.archivedAt
					? () => unarchiveBoardFn({ data: { boardId } })
					: undefined
			}
			boardKey={board.key}
			changeKey={(key) => changeBoardKeyFn({ data: { boardId, key } })}
		/>
	);
}
