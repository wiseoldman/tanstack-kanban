import { createFileRoute, useRouter } from "@tanstack/react-router";

import { BoardList } from "#/features/board/BoardList";
import { createBoardFn, getBoards } from "#/features/board/boards.functions";
import { allTemplateChoices } from "#/features/templates/builtin";
import {
	createBoardFromTemplateFn,
	getTemplates,
} from "#/features/templates/templates.functions";

export const Route = createFileRoute("/")({
	loader: async () => {
		const [boards, templates] = await Promise.all([
			getBoards(),
			getTemplates(),
		]);
		return { boards, templates: allTemplateChoices(templates) };
	},
	component: Home,
});

function Home() {
	const router = useRouter();
	const { boards, templates } = Route.useLoaderData();

	async function create(name: string, templateId?: string) {
		await (templateId
			? createBoardFromTemplateFn({ data: { name, templateId } })
			: createBoardFn({ data: { name } }));
		await router.invalidate();
	}

	return <BoardList boards={boards} onCreate={create} templates={templates} />;
}
