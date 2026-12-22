import {
	useMutation,
	useQuery,
	useQueryClient,
	useSuspenseQuery,
} from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";

import { BoardList, type BoardsTab } from "#/features/board/BoardList";
import {
	boardsQuery,
	loadBoards,
	refreshBoardLists,
} from "#/features/board/board-queries";
import { createBoardFn } from "#/features/board/boards.functions";
import { allTemplateChoices } from "#/features/templates/builtin";
import {
	loadTemplates,
	templatesQuery,
} from "#/features/templates/template-queries";
import { createBoardFromTemplateFn } from "#/features/templates/templates.functions";

/** `?tab=archived` shows the archived Boards; Active, the default, has no param. */
type BoardsSearch = { tab?: "archived" };

/** The search params that show `tab`. */
function searchFor(tab: BoardsTab): BoardsSearch {
	return tab === "archived" ? { tab } : {};
}

/** The tab the search params show. */
function tabOf(search: { tab?: unknown }): BoardsTab {
	return search.tab === "archived" ? "archived" : "active";
}

/** Only Active offers New board, so only it needs the Templates to pick from. */
function offersNew(tab: BoardsTab): boolean {
	return tab === "active";
}

export const Route = createFileRoute("/")({
	validateSearch: (search: Record<string, unknown>) => searchFor(tabOf(search)),
	loaderDeps: ({ search }) => ({ tab: tabOf(search) }),
	loader: {
		handler: async ({ context: { queryClient }, deps: { tab } }) => {
			await Promise.all([
				loadBoards(queryClient, tab),
				offersNew(tab) ? loadTemplates(queryClient) : undefined,
			]);
		},
		// On a second visit too, wait for a list that a change made out of date.
		// The router would otherwise show the old one while it loads.
		staleReloadMode: "blocking",
	},
	component: Home,
});

function Home() {
	const queryClient = useQueryClient();
	const navigate = Route.useNavigate();
	const tab = tabOf(Route.useSearch());
	const boards = useSuspenseQuery(boardsQuery(tab)).data;
	const { data: ownTemplates = [] } = useQuery({
		...templatesQuery,
		enabled: offersNew(tab),
	});

	const create = useMutation({
		mutationFn: ({
			name,
			templateId,
		}: {
			name: string;
			templateId?: string;
		}) =>
			templateId
				? createBoardFromTemplateFn({ data: { name, templateId } })
				: createBoardFn({ data: { name } }),
		onSuccess: () => refreshBoardLists(queryClient),
	});

	return (
		<BoardList
			tab={tab}
			onTabChange={(next) => void navigate({ search: searchFor(next) })}
			boards={boards}
			onCreate={async (name, templateId) => {
				await create.mutateAsync({ name, templateId });
			}}
			templates={allTemplateChoices(ownTemplates)}
		/>
	);
}
