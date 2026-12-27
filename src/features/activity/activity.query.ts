import { infiniteQueryOptions } from "@tanstack/react-query";

import { viewKey } from "#/features/board/board-queries";

import { getActivity } from "./activity.functions";
import type { ActivityShow } from "./activity-line";

/** The start of the keys of one Card's lists: its activity and its comments. */
export const activityKey = (boardId: string, cardId: string) => [
	...viewKey({ boardId }),
	"activity",
	cardId,
];

/**
 * What `show` says of one Card on a Board, a page of lines at a time. Its key
 * starts with the Board's, so every change that refreshes the Board
 * (`refreshView`) refreshes it too.
 */
export const activityQuery = (
	boardId: string,
	cardId: string,
	show: ActivityShow,
) =>
	infiniteQueryOptions({
		queryKey: [...activityKey(boardId, cardId), show],
		queryFn: ({ pageParam }) =>
			getActivity({ data: { cardId, show, before: pageParam } }),
		initialPageParam: undefined as number | undefined,
		getNextPageParam: (page) => page.older,
	});
