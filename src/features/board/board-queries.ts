import {
	type QueryClient,
	type QueryKey,
	queryOptions,
} from "@tanstack/react-query";

import type { BoardsTab } from "./BoardList";
import { getBoards } from "./boards.functions";

/** The start of both lists' keys. */
const BOARD_LISTS_KEY = ["boards", "list"];

/** The User's Boards in one tab of `/`; Active and Archived are cached apart. */
export const boardsQuery = (tab: BoardsTab) =>
	queryOptions({
		queryKey: [...BOARD_LISTS_KEY, tab],
		queryFn: () => getBoards({ data: { archived: tab === "archived" } }),
	});

/**
 * For a loader: fetches the list if it isn't cached, or if a change made it
 * out of date, so the page never opens on the list from before the change.
 * A list that is only old is left for the page to refresh in the background.
 */
export async function loadBoards(
	queryClient: QueryClient,
	tab: BoardsTab,
): Promise<void> {
	await queryClient.fetchQuery({ ...boardsQuery(tab), staleTime: Infinity });
}

/** Call after any change that shows on `/`: refreshes Active and Archived. */
export function refreshBoardLists(queryClient: QueryClient): Promise<void> {
	return refreshLists(queryClient, BOARD_LISTS_KEY);
}

/**
 * Marks the lists under `queryKey` out of date. One on screen is fetched
 * again before this resolves; the others wait for their next visit.
 */
export async function refreshLists(
	queryClient: QueryClient,
	queryKey: QueryKey,
): Promise<void> {
	// A list already on its way to a page may have been read before the
	// change, and arriving would mark it fresh: mark it again once it's here.
	for (const query of queryClient
		.getQueryCache()
		.findAll({ queryKey, type: "inactive", fetchStatus: "fetching" })) {
		const again = () =>
			queryClient.invalidateQueries({ queryKey: query.queryKey });
		query.promise?.then(again, again);
	}
	await queryClient.invalidateQueries({ queryKey });
}
