import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, notFound, useRouter } from "@tanstack/react-router";

import { BoardView, validateBoardSearch } from "#/features/board/BoardView";
import { refreshBoardLists } from "#/features/board/board-queries";
import { TemplateNotFound } from "#/features/templates/TemplateNotFound";
import { loadTemplates } from "#/features/templates/template-queries";
import {
	createBoardFromTemplateFn,
	deleteTemplateFn,
	getTemplate,
	renameTemplateFn,
} from "#/features/templates/templates.functions";

export const Route = createFileRoute("/templates/$templateId")({
	validateSearch: validateBoardSearch,
	loader: async ({ params }) => {
		const view = await getTemplate({
			data: { templateId: params.templateId },
		});
		// Another User's Template is a 404 too, like a missing one.
		if (!view) throw notFound();
		return view;
	},
	head: ({ loaderData }) => ({
		meta: [
			{
				title: loaderData
					? `${loaderData.template.name} · Templates · TanStack Kanban`
					: "Template not found · TanStack Kanban",
			},
		],
	}),
	component: TemplateRoute,
	notFoundComponent: TemplateNotFound,
});

/** An own Template in the board view, with Use template in its actions menu. */
function TemplateRoute() {
	const { template, columns, cards, labels } = Route.useLoaderData();
	const navigate = Route.useNavigate();
	const router = useRouter();
	const queryClient = useQueryClient();
	const templateId = template.id;

	async function use(name: string) {
		const board = await createBoardFromTemplateFn({
			data: { name, templateId },
		});
		await refreshBoardLists(queryClient);
		await router.navigate({
			to: "/boards/$boardId",
			params: { boardId: board.id },
		});
	}

	return (
		<BoardView
			kind="template"
			holder={{ templateId }}
			name={template.name}
			columns={columns}
			cards={cards}
			labels={labels}
			search={Route.useSearch()}
			onSearch={(update, replace) =>
				void navigate({ search: update, replace, resetScroll: false })
			}
			rename={(name) => renameTemplateFn({ data: { templateId, name } })}
			remove={() => deleteTemplateFn({ data: { templateId } })}
			afterDelete={async () => {
				// The list is this page's parent, so going there doesn't wait for its
				// loader: fetch the list first, or it would open with the deleted
				// Template still on it. If that fails, the list tries again itself.
				await loadTemplates(queryClient).catch(() => {});
				await router.navigate({ to: "/templates" });
			}}
			makeBoard={use}
		/>
	);
}
