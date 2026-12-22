import { type QueryClient, queryOptions } from "@tanstack/react-query";

import { refreshLists } from "#/features/board/board-queries";

import { getTemplates } from "./templates.functions";

/** The User's own Templates, for `/templates` and the New board dialog. */
export const templatesQuery = queryOptions({
	queryKey: ["templates", "list"],
	queryFn: () => getTemplates(),
});

/** For a loader: like `loadBoards`, for the Templates. */
export async function loadTemplates(queryClient: QueryClient): Promise<void> {
	await queryClient.fetchQuery({ ...templatesQuery, staleTime: Infinity });
}

/** Call after any change that shows on `/templates` or in the New board dialog. */
export function refreshTemplateList(queryClient: QueryClient): Promise<void> {
	return refreshLists(queryClient, templatesQuery.queryKey);
}
