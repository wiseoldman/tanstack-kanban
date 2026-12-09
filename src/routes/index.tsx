import { createFileRoute, useRouter } from "@tanstack/react-router";

import { BoardList } from "#/features/board/BoardList";
import { createBoardFn, getBoards } from "#/features/board/boards.functions";
import { templateChoices } from "#/features/templates/builtin";
import { createBoardFromTemplateFn } from "#/features/templates/templates.functions";

export const Route = createFileRoute("/")({
	loader: () => getBoards(),
	component: Home,
});

function Home() {
	const router = useRouter();

	async function create(name: string, templateId?: string) {
		await (templateId
			? createBoardFromTemplateFn({ data: { name, templateId } })
			: createBoardFn({ data: { name } }));
		await router.invalidate();
	}

	return (
		<BoardList
			boards={Route.useLoaderData()}
			onCreate={create}
			templates={templateChoices}
		/>
	);
}
