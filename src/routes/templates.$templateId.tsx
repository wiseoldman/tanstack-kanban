import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, notFound, useRouter } from "@tanstack/react-router";

import { BoardView, validateBoardSearch } from "#/features/board/BoardView";
import { loadQuery, refreshBoardLists } from "#/features/board/board-queries";
import { useView } from "#/features/board/instant-changes";
import { usePageTitle } from "#/features/board/use-page-title";
import { TemplateNotFound } from "#/features/templates/TemplateNotFound";
import {
	loadTemplates,
	templateQuery,
} from "#/features/templates/template-queries";
import {
	createBoardFromTemplateFn,
	deleteTemplateFn,
	renameTemplateFn,
} from "#/features/templates/templates.functions";
import { showWorkspace } from "#/features/workspaces/workspace-queries";

/** The page's title, by the Template's name; without one, it wasn't found. */
const titleOf = (name: string | undefined) =>
	name === undefined
		? "Template not found · TanStack Kanban"
		: `${name} · Templates · TanStack Kanban`;

export const Route = createFileRoute("/templates/$templateId")({
	validateSearch: validateBoardSearch,
	loader: {
		handler: async ({
			context: { queryClient },
			params: { templateId },
			preload,
		}) => {
			const view = await loadQuery(queryClient, templateQuery(templateId));
			// Another User's Template is a 404 too, like a missing one.
			if (!view) throw notFound();
			// Not on hover: only a visit switches to the Template's Workspace.
			if (!preload) {
				await showWorkspace(queryClient, view.workspaceId);
				// For going back, which doesn't run the list's loader.
				await loadTemplates(queryClient, view.workspaceId).catch(() => {});
			}
			return { name: view.template.name };
		},
		// As on `/`: never show the Template from before a change.
		staleReloadMode: "blocking",
	},
	head: ({ loaderData }) => ({ meta: [{ title: titleOf(loaderData?.name) }] }),
	component: TemplateRoute,
	notFoundComponent: TemplateNotFound,
});

/** An own Template in the board view, with Use template in its actions menu. */
function TemplateRoute() {
	const { templateId } = Route.useParams();
	const view = useView(templateQuery(templateId));
	const search = Route.useSearch();
	const navigate = Route.useNavigate();
	const router = useRouter();
	const queryClient = useQueryClient();
	usePageTitle(titleOf(view?.template.name));

	/** Use template opens the new Board. */
	const makeBoard = useMutation({
		mutationFn: (name: string) =>
			createBoardFromTemplateFn({
				data: { name, templateId, workspaceId: view?.workspaceId ?? "" },
			}),
		onSuccess: async (board) => {
			await refreshBoardLists(queryClient);
			await router.navigate({
				to: "/boards/$boardId",
				params: { boardId: board.id },
			});
		},
	});

	// Deleted since it was opened, in another tab or on another device.
	if (!view) return <TemplateNotFound />;
	const { template, columns, cards, labels } = view;

	return (
		<BoardView
			kind="template"
			holder={{ templateId }}
			name={template.name}
			columns={columns}
			cards={cards}
			labels={labels}
			search={search}
			onSearch={(update, replace) =>
				void navigate({ search: update, replace, resetScroll: false })
			}
			rename={(name) => renameTemplateFn({ data: { templateId, name } })}
			remove={() => deleteTemplateFn({ data: { templateId } })}
			leave={() => router.navigate({ to: "/templates" })}
			makeBoard={async (name) => {
				await makeBoard.mutateAsync(name);
			}}
		/>
	);
}
