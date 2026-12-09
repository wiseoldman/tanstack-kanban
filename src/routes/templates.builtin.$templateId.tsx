import { createFileRoute, notFound, useRouter } from "@tanstack/react-router";

import { BoardPreview } from "#/features/board/BoardPreview";
import { findBuiltinTemplate } from "#/features/templates/builtin";
import { TemplateNotFound } from "#/features/templates/TemplateNotFound";
import { createBoardFromTemplateFn } from "#/features/templates/templates.functions";
import { UseTemplateDialog } from "#/features/templates/UseTemplateDialog";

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

	async function use(name: string) {
		const board = await createBoardFromTemplateFn({
			data: { name, templateId: template.id },
		});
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
