import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, notFound, useRouter } from "@tanstack/react-router";

import { BoardPreview } from "#/features/board/BoardPreview";
import { refreshBoardLists } from "#/features/board/board-queries";
import { findBuiltinTemplate } from "#/features/templates/builtin";
import { TemplateNotFound } from "#/features/templates/TemplateNotFound";
import { createBoardFromTemplateFn } from "#/features/templates/templates.functions";
import { UseTemplateDialog } from "#/features/templates/UseTemplateDialog";
import { useCurrentWorkspaceId } from "#/features/workspaces/workspace-queries";

export const Route = createFileRoute("/templates/builtin/$templateId")({
	// Built-in Templates live in code, so there is nothing to fetch.
	loader: ({ params }) => {
		const template = findBuiltinTemplate(params.templateId);
		if (!template) throw notFound();
		return template;
	},
	head: ({ loaderData }) => ({
		meta: [
			{
				title: loaderData
					? `${loaderData.name} · Templates · TanStack Kanban`
					: "Template not found · TanStack Kanban",
			},
		],
	}),
	component: BuiltinTemplatePreview,
	notFoundComponent: TemplateNotFound,
});

function BuiltinTemplatePreview() {
	const template = Route.useLoaderData();
	const router = useRouter();
	const queryClient = useQueryClient();
	const workspaceId = useCurrentWorkspaceId();

	async function use(name: string) {
		const board = await createBoardFromTemplateFn({
			data: { name, templateId: template.id, workspaceId },
		});
		await refreshBoardLists(queryClient);
		await router.navigate({
			to: "/boards/$boardId",
			params: { boardId: board.id },
		});
	}

	return (
		<BoardPreview
			name={template.name}
			columns={template.contents.columns}
			labels={template.contents.labels}
			actions={<UseTemplateDialog templateName={template.name} onUse={use} />}
		/>
	);
}
