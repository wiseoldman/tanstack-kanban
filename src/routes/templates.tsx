import {
	createFileRoute,
	Outlet,
	useChildMatches,
} from "@tanstack/react-router";

import { TemplateList } from "#/features/templates/TemplateList";

export const Route = createFileRoute("/templates")({
	head: () => ({ meta: [{ title: "Templates · TanStack Kanban" }] }),
	component: Templates,
});

/**
 * The file name makes this the parent of a Template's preview
 * (`templates.builtin.$templateId.tsx`), so it shows the preview in place
 * of the list when one is open.
 */
function Templates() {
	return useChildMatches().length > 0 ? <Outlet /> : <TemplateList />;
}
