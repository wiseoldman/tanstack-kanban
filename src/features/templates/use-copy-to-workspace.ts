import { useQuery, useQueryClient } from "@tanstack/react-query";

import {
	useWorkspaces,
	workspacesQuery,
} from "#/features/workspaces/workspace-queries";

import { templateQuery } from "./template-queries";
import { copyTemplateFn } from "./templates.functions";

/**
 * Copy to workspace for the board view of an own Template (`templateId`):
 * the User's other Workspaces, and the copy to one of them, saved through
 * `saved`. Undefined on a Board, and while the User has no Workspace but the
 * Template's.
 */
export function useCopyToWorkspace(
	templateId: string | undefined,
	saved: (save: () => Promise<unknown>) => Promise<void>,
) {
	const queryClient = useQueryClient();
	const { all = [] } = useWorkspaces();
	// The Template's page loads it; this only reads which Workspace it is in.
	const { data: from } = useQuery({
		...templateQuery(templateId ?? ""),
		enabled: false,
		select: (view) => view?.workspaceId,
	});
	const workspaces = all.filter((w) => w.id !== from);
	if (!templateId || !from || workspaces.length === 0) return undefined;
	return {
		workspaces,
		onCopy: async (workspaceId: string) => {
			try {
				await saved(() =>
					copyTemplateFn({ data: { templateId, workspaceId } }),
				);
			} catch (error) {
				// The chosen Workspace may be gone, deleted elsewhere.
				void queryClient.invalidateQueries(workspacesQuery);
				throw error;
			}
		},
	};
}
