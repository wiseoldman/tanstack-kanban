import { createFileRoute, useRouter } from "@tanstack/react-router";

import { BoardList, type BoardsTab } from "#/features/board/BoardList";
import { createBoardFn, getBoards } from "#/features/board/boards.functions";
import { allTemplateChoices } from "#/features/templates/builtin";
import {
	createBoardFromTemplateFn,
	getTemplates,
} from "#/features/templates/templates.functions";

/** `?tab=archived` shows the archived Boards; Active, the default, has no param. */
type BoardsSearch = { tab?: "archived" };

export const Route = createFileRoute("/")({
	validateSearch: (search: Record<string, unknown>): BoardsSearch =>
		search.tab === "archived" ? { tab: "archived" } : {},
	loaderDeps: ({ search }) => ({ archived: search.tab === "archived" }),
	loader: async ({ deps: { archived } }) => {
		// Templates are only for New board, which only Active offers.
		const [boards, templates] = await Promise.all([
			getBoards({ data: { archived } }),
			archived ? Promise.resolve([]) : getTemplates(),
		]);
		return { boards, templates: allTemplateChoices(templates) };
	},
	component: Home,
});

function Home() {
	const router = useRouter();
	const navigate = Route.useNavigate();
	const { tab: shown } = Route.useSearch();
	const { boards, templates } = Route.useLoaderData();
	const tab: BoardsTab = shown ?? "active";

	async function create(name: string, templateId?: string) {
		await (templateId
			? createBoardFromTemplateFn({ data: { name, templateId } })
			: createBoardFn({ data: { name } }));
		await router.invalidate();
	}

	return (
		<BoardList
			tab={tab}
			onTabChange={(next) =>
				void navigate({
					search: next === "archived" ? { tab: "archived" } : {},
				})
			}
			boards={boards}
			onCreate={create}
			templates={templates}
		/>
	);
}
