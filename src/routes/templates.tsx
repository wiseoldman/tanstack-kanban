import {
	createFileRoute,
	Outlet,
	useChildMatches,
	useRouter,
} from "@tanstack/react-router";

import { TemplateList } from "#/features/templates/TemplateList";
import {
	createTemplateFn,
	getTemplates,
} from "#/features/templates/templates.functions";

export const Route = createFileRoute("/templates")({
	loader: () => getTemplates(),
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
	const own = Route.useLoaderData();
	const router = useRouter();

	/** New opens the new, empty Template to fill in. */
	async function create(name: string) {
		const template = await createTemplateFn({ data: { name } });
		await router.navigate({
			to: "/templates/$templateId",
			params: { templateId: template.id },
		});
	}

	return useChildMatches().length > 0 ? (
		<Outlet />
	) : (
		<TemplateList own={own} onCreate={create} />
	);
}
