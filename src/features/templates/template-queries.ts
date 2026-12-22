import { type QueryClient, queryOptions } from "@tanstack/react-query";

import { loadQuery, refresh, viewKey } from "#/features/board/board-queries";

import { getTemplate, getTemplates } from "./templates.functions";

/** The User's own Templates, for `/templates` and the New board dialog. */
export const templatesQuery = queryOptions({
	queryKey: ["templates", "list"],
	queryFn: () => getTemplates(),
});

/** One own Template with all it holds, or null when missing or someone else's. */
export const templateQuery = (templateId: string) =>
	queryOptions({
		queryKey: viewKey({ templateId }),
		queryFn: () => getTemplate({ data: { templateId } }),
	});

/** `loadQuery` for the Templates list. */
export async function loadTemplates(queryClient: QueryClient): Promise<void> {
	await loadQuery(queryClient, templatesQuery);
}

/**
 * Call after any change that shows on `/templates` or in the New board
 * dialog. Unlike the Boards lists, this one is fetched again at once if it is
 * cached: `/templates` is the parent of a Template's page, so going back to
 * it doesn't run its loader, and it would open on the old list.
 */
export async function refreshTemplateList(
	queryClient: QueryClient,
): Promise<void> {
	const { queryKey } = templatesQuery;
	if (queryClient.getQueryData(queryKey) === undefined) {
		return refresh(queryClient, queryKey);
	}
	// A fetch under way may have been read before the change.
	await queryClient.cancelQueries({ queryKey });
	await refresh(queryClient, queryKey);
	// If this fails, the list tries again when it shows.
	await loadTemplates(queryClient).catch(() => {});
}
