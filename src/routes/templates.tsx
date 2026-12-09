import { createFileRoute } from "@tanstack/react-router";

import { ComingSoon } from "#/features/shell/ComingSoon";

export const Route = createFileRoute("/templates")({
	head: () => ({ meta: [{ title: "Templates · TanStack Kanban" }] }),
	component: () => <ComingSoon title="Templates" />,
});
