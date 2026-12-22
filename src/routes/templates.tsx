import {
	useMutation,
	useQueryClient,
	useSuspenseQuery,
} from "@tanstack/react-query";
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

export const Route = createFileRoute("/templates")({
	loader: {
		handler: ({ context }) => loadTemplates(context.queryClient),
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
	return useChildMatches().length > 0 ? <Outlet /> : <List />;
}

/** Reads the list only while it shows, so an open Template never refetches it. */
function List() {
	const own = useSuspenseQuery(templatesQuery).data;
	const router = useRouter();
	const queryClient = useQueryClient();

	const create = useMutation({
		mutationFn: (name: string) => createTemplateFn({ data: { name } }),
		// Not waited for: New leaves this page.
		onSuccess: () => void refreshTemplateList(queryClient),
	});

	return (
		<TemplateList
			own={own}
			// New opens the new, empty Template to fill in.
			onCreate={async (name) => {
				const template = await create.mutateAsync(name);
				await router.navigate({
					to: "/templates/$templateId",
					params: { templateId: template.id },
				});
			}}
		/>
	);
}
