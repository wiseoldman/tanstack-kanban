import { type QueryClient, queryOptions } from "@tanstack/react-query";

import { loadQuery, refresh, viewKey } from "#/features/board/board-queries";

import { getTemplate, getTemplates } from "./templates.functions";

/** The start of every Workspace's list key. */
const TEMPLATE_LISTS_KEY = ["templates", "list"];

/**
 * The User's own Templates in one Workspace, for `/templates` and the New
 * board dialog.
 */
export const templatesQuery = (workspaceId: string) =>
	queryOptions({
		queryKey: [...TEMPLATE_LISTS_KEY, workspaceId],
		queryFn: () => getTemplates({ data: { workspaceId } }),
	});

/** One own Template with all it holds, or null when missing or someone else's. */
export const templateQuery = (templateId: string) =>
	queryOptions({
		queryKey: viewKey({ templateId }),
		queryFn: () => getTemplate({ data: { templateId } }),
	});

/** `loadQuery` for one Workspace's Templates. */
export async function loadTemplates(
	queryClient: QueryClient,
	workspaceId: string,
): Promise<void> {
	await loadQuery(queryClient, templatesQuery(workspaceId));
}

/**
 * Call after any change that shows on `/templates` or in the New board
 * dialog. Unlike the Boards lists, a cached one is fetched again at once:
 * `/templates` is the parent of a Template's page, so going back to it
 * doesn't run its loader, and it would open on the old list.
 */
export async function refreshTemplateList(
	queryClient: QueryClient,
): Promise<void> {
	const queryKey = TEMPLATE_LISTS_KEY;
	const cached = queryClient
		.getQueryCache()
		.findAll({ queryKey })
		.filter((query) => query.state.data !== undefined)
		.map((query) => String(query.queryKey[2]));
	// A fetch under way may have been read before the change.
	await queryClient.cancelQueries({
		queryKey,
		predicate: (query) => query.state.data !== undefined,
	});
	await refresh(queryClient, queryKey);
	// If this fails, the list tries again when it shows.
	await Promise.all(
		cached.map((workspaceId) =>
			loadTemplates(queryClient, workspaceId).catch(() => {}),
		),
	);
}
