import { infiniteQueryOptions } from "@tanstack/react-query";

import { viewKey } from "#/features/board/board-queries";

import { getActivity } from "./activity.functions";

/**
 * The activity of one Card on a Board, a page of lines at a time. Its key
 * starts with the Board's, so every change that refreshes the Board
 * (`refreshView`) refreshes it too.
 */
export const activityQuery = (boardId: string, cardId: string) =>
	infiniteQueryOptions({
		queryKey: [...viewKey({ boardId }), "activity", cardId],
		queryFn: ({ pageParam }) =>
			getActivity({ data: { cardId, before: pageParam } }),
		initialPageParam: undefined as number | undefined,
		getNextPageParam: (page) => page.older,
	});
