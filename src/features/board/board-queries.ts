import {
	type FetchQueryOptions,
	type QueryClient,
	type QueryFilters,
	type QueryKey,
	queryOptions,
} from "@tanstack/react-query";

import type { BoardsTab } from "./BoardList";
import { getBoard, getBoards } from "./boards.functions";
import type { Holder } from "./holder";

/** The start of both lists' keys. */
const BOARD_LISTS_KEY = ["boards", "list"];

/**
 * The User's Boards in one Workspace and tab of `/`; each Workspace, and
 * Active and Archived, are cached apart.
 */
export const boardsQuery = (workspaceId: string, tab: BoardsTab) =>
	queryOptions({
		queryKey: [...BOARD_LISTS_KEY, workspaceId, tab],
		queryFn: () =>
			getBoards({ data: { workspaceId, archived: tab === "archived" } }),
	});

/**
 * The cache entry of one Board or own Template, with its Columns, Cards and
 * Labels. It names the Board, never its owner (ADR 0005).
 */
export const viewKey = (holder: Holder) =>
	"boardId" in holder
		? ["boards", "view", holder.boardId]
		: ["templates", "view", holder.templateId];

/** One Board with all it holds, or null when it is missing or someone else's. */
export const boardQuery = (boardId: string) =>
	queryOptions({
		queryKey: viewKey({ boardId }),
		queryFn: () => getBoard({ data: { boardId } }),
	});

/**
 * For a loader: fetches the data if it isn't cached, or if a change made it
 * out of date, so a page never opens on what was there before the change.
 * Data that is only old is left for the page to refresh in the background.
 */
export function loadQuery<T, Key extends QueryKey>(
	queryClient: QueryClient,
	query: FetchQueryOptions<T, Error, T, Key>,
): Promise<T> {
	return queryClient.fetchQuery({ ...query, staleTime: Infinity });
}

/** `loadQuery` for the Boards in one Workspace and tab of `/`. */
export async function loadBoards(
	queryClient: QueryClient,
	workspaceId: string,
	tab: BoardsTab,
): Promise<void> {
	await loadQuery(queryClient, boardsQuery(workspaceId, tab));
}

/** Call after any change that shows on `/`: refreshes every Workspace's lists. */
export function refreshBoardLists(queryClient: QueryClient): Promise<void> {
	return refresh(queryClient, BOARD_LISTS_KEY);
}

/**
 * Call after any change to a Board or Template, or to what is on it. What is
 * cached under its key, like an open Card's activity, refreshes too, but a
 * change never waits for that.
 */
export function refreshView(
	queryClient: QueryClient,
	holder: Holder,
): Promise<void> {
	const key = viewKey(holder);
	void refresh(queryClient, key, {
		predicate: ({ queryKey }) => queryKey.length > key.length,
	});
	return refresh(queryClient, key, { exact: true });
}

/**
 * Like `refreshView`, for a change that leaves the page: the next visit
 * fetches it, and the page doesn't show the change on its way out.
 */
export async function expireView(
	queryClient: QueryClient,
	holder: Holder,
): Promise<void> {
	const queryKey = viewKey(holder);
	// A refresh under way may have been read before the change.
	await queryClient.cancelQueries({ queryKey });
	await queryClient.invalidateQueries({ queryKey, refetchType: "none" });
}

/**
 * Marks what is cached under `queryKey` out of date. What is on screen is
 * fetched again before this resolves; the rest waits for its next visit.
 * `only` narrows down which.
 */
export async function refresh(
	queryClient: QueryClient,
	queryKey: QueryKey,
	only: Pick<QueryFilters, "exact" | "predicate"> = {},
): Promise<void> {
	// Data already on its way to a page may have been read before the change,
	// and arriving would mark it fresh: mark it again once it's here. What is
	// on screen starts over instead, unless this is its first load.
	for (const query of queryClient
		.getQueryCache()
		.findAll({ ...only, queryKey, fetchStatus: "fetching" })) {
		if (query.isActive() && query.state.data !== undefined) continue;
		const again = () =>
			queryClient.invalidateQueries({ queryKey: query.queryKey });
		query.promise?.then(again, again);
	}
	await queryClient.invalidateQueries({ ...only, queryKey });
}
