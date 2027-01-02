import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
	createFileRoute,
	Outlet,
	useChildMatches,
	useRouter,
} from "@tanstack/react-router";

import { TemplateList } from "#/features/templates/TemplateList";
import {
	loadTemplates,
	refreshTemplateList,
	templatesQuery,
} from "#/features/templates/template-queries";
import { createTemplateFn } from "#/features/templates/templates.functions";
import {
	loadCurrentWorkspace,
	useCurrentWorkspaceId,
} from "#/features/workspaces/workspace-queries";

export const Route = createFileRoute("/templates")({
	loader: {
		handler: async ({ context: { queryClient } }) => {
			const workspaceId = await loadCurrentWorkspace(queryClient);
			await loadTemplates(queryClient, workspaceId);
		},
		// As on `/`: never show the list from before a change.
		staleReloadMode: "blocking",
	},
	head: () => ({ meta: [{ title: "Templates · TanStack Kanban" }] }),
	component: Templates,
});

/**
 * The file name makes this the parent of a Template's page
 * (`templates.$templateId.tsx`) and a built-in one's preview
 * (`templates.builtin.$templateId.tsx`), so it shows that in place of the
 * list when one is open.
 */
function Templates() {
	const listShows = useChildMatches().length === 0;
	// Off while a Template is open, so its page never refetches the list. Still
	// read here then, which keeps it cached: coming back doesn't run the loader.
	const workspaceId = useCurrentWorkspaceId();
	const { data: own = [] } = useQuery({
		...templatesQuery(workspaceId),
		enabled: listShows,
	});
	const router = useRouter();
	const queryClient = useQueryClient();

	const create = useMutation({
		mutationFn: (name: string) =>
			createTemplateFn({ data: { name, workspaceId } }),
		// Not waited for: New leaves this page.
		onSuccess: () => void refreshTemplateList(queryClient),
	});

	/** New opens the new, empty Template to fill in. */
	async function createAndOpen(name: string) {
		const template = await create.mutateAsync(name);
		await router.navigate({
			to: "/templates/$templateId",
			params: { templateId: template.id },
		});
	}

	return listShows ? (
		<TemplateList own={own} onCreate={createAndOpen} />
	) : (
		<Outlet />
	);
}
