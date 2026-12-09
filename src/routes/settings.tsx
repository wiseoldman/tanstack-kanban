import { createFileRoute } from "@tanstack/react-router";

import { ComingSoon } from "#/features/shell/ComingSoon";

export const Route = createFileRoute("/settings")({
	head: () => ({ meta: [{ title: "Settings · TanStack Kanban" }] }),
	component: () => <ComingSoon title="Settings" />,
});
