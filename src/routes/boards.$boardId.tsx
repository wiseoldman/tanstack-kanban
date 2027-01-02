import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, notFound, useRouter } from "@tanstack/react-router";

import { BoardNotFound } from "#/features/board/BoardPage";
import { BoardView, validateBoardSearch } from "#/features/board/BoardView";
import { boardQuery, loadQuery } from "#/features/board/board-queries";
import {
	archiveBoardFn,
	changeBoardKeyFn,
	deleteBoardFn,
	renameBoardFn,
	unarchiveBoardFn,
} from "#/features/board/boards.functions";
import { useView } from "#/features/board/instant-changes";
import { usePageTitle } from "#/features/board/use-page-title";
import { refreshTemplateList } from "#/features/templates/template-queries";
import { makeTemplateFn } from "#/features/templates/templates.functions";
import { showWorkspace } from "#/features/workspaces/workspace-queries";

/** The page's title, by the Board's name; without one, it wasn't found. */
const titleOf = (name: string | undefined) =>
	`${name ?? "Board not found"} · TanStack Kanban`;

export const Route = createFileRoute("/boards/$boardId")({
	validateSearch: validateBoardSearch,
	loader: {
		handler: async ({
			context: { queryClient },
			params: { boardId },
			preload,
		}) => {
			const view = await loadQuery(queryClient, boardQuery(boardId));
			// Another User's Board comes back null too, so it is a 404 just like a
			// missing one, never a 403 that would give away that it exists.
			if (!view) throw notFound();
			// Not on hover: only a visit switches to the Board's Workspace.
			if (!preload) await showWorkspace(queryClient, view.workspaceId);
			return { name: view.board.name };
		},
		// As on `/`: never show the Board from before a change.
		staleReloadMode: "blocking",
	},
	head: ({ loaderData }) => ({ meta: [{ title: titleOf(loaderData?.name) }] }),
	component: BoardRoute,
	notFoundComponent: BoardNotFound,
});

function BoardRoute() {
	const { boardId } = Route.useParams();
	const view = useView(boardQuery(boardId));
	const search = Route.useSearch();
	const navigate = Route.useNavigate();
	const router = useRouter();
	const queryClient = useQueryClient();
	usePageTitle(titleOf(view?.board.name));

	/** Make template opens the new Template. */
	const makeTemplate = useMutation({
		mutationFn: (name: string) => makeTemplateFn({ data: { boardId, name } }),
		onSuccess: async (template) => {
			await refreshTemplateList(queryClient);
			await router.navigate({
				to: "/templates/$templateId",
				params: { templateId: template.id },
			});
		},
	});

	// Deleted since it was opened, in another tab or on another device.
	if (!view) return <BoardNotFound />;
	const { board, columns, cards, labels } = view;

	return (
		<BoardView
			kind="board"
			holder={{ boardId }}
			name={board.name}
			columns={columns}
			cards={cards}
			labels={labels}
			search={search}
			onSearch={(update, replace, cardPage) =>
				void navigate({
					search: update,
					replace,
					resetScroll: false,
					// The router stays on the Board, with the dialog; a refresh
					// goes to the page the address bar shows.
					mask: cardPage
						? {
								to: "/boards/$boardId/cards/$card",
								params: { boardId, card: cardPage },
								unmaskOnReload: true,
							}
						: undefined,
				})
			}
			rename={(name) => renameBoardFn({ data: { boardId, name } })}
			remove={() => deleteBoardFn({ data: { boardId } })}
			leave={() => router.navigate({ to: "/" })}
			makeTemplate={async (name) => {
				await makeTemplate.mutateAsync(name);
			}}
			// An archived Board offers Unarchive instead of Archive, and stays
			// open when unarchived.
			archive={
				board.archivedAt
					? undefined
					: () => archiveBoardFn({ data: { boardId } })
			}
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
