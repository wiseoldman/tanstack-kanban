import {
	type QueryClient,
	queryOptions,
	skipToken,
	useQuery,
} from "@tanstack/react-query";

import { readRememberedWorkspace } from "./remembered";
import { getWorkspaces } from "./workspaces.functions";

/** The User's Workspaces, oldest first. */
export const workspacesQuery = queryOptions({
	queryKey: ["workspaces", "list"],
	queryFn: () => getWorkspaces(),
});

/**
 * The id of the Workspace this tab shows. Only the browser knows it: it is
 * set, never fetched, so a switch in another tab leaves this one alone.
 */
export const currentWorkspaceIdQuery = queryOptions<string>({
	queryKey: ["workspaces", "current"],
	queryFn: skipToken,
	staleTime: Number.POSITIVE_INFINITY,
	gcTime: Number.POSITIVE_INFINITY,
});

/**
 * For a loader: the id of the Workspace to show. The first time it is the
 * one this browser remembers, or the oldest when that isn't one of the
 * User's.
 */
export async function loadCurrentWorkspace(
	queryClient: QueryClient,
): Promise<string> {
	const all = await queryClient.ensureQueryData(workspacesQuery);
	// Read after the wait: a page may have switched meanwhile (`showWorkspace`).
	const held = queryClient.getQueryData(currentWorkspaceIdQuery.queryKey);
	if (held && all.some((w) => w.id === held)) return held;
	const remembered = readRememberedWorkspace();
	const id = (all.find((w) => w.id === remembered) ?? all[0])?.id;
	if (!id) throw new Error("The User has no Workspace");
	switchWorkspace(queryClient, id);
	return id;
}

export function switchWorkspace(
	queryClient: QueryClient,
	workspaceId: string,
): void {
	queryClient.setQueryData(currentWorkspaceIdQuery.queryKey, workspaceId);
}

/**
 * For the loader of a page that is in a Workspace (a Board, Card or own
 * Template): switches to it.
 */
export async function showWorkspace(
	queryClient: QueryClient,
	workspaceId: string,
): Promise<void> {
	await loadCurrentWorkspace(queryClient);
	const all = queryClient.getQueryData(workspacesQuery.queryKey);
	if (!all?.some((w) => w.id === workspaceId)) {
		// Made in another tab or on another device since the list was read.
		await queryClient
			.fetchQuery({ ...workspacesQuery, staleTime: 0 })
			.catch(() => {});
	}
	switchWorkspace(queryClient, workspaceId);
}

/** The Workspaces and the one the page shows, once they are loaded. */
export function useWorkspaces() {
	const { data: all } = useQuery(workspacesQuery);
	const { data: id } = useQuery(currentWorkspaceIdQuery);
	return { all, current: all?.find((w) => w.id === id) ?? all?.[0] };
}

/**
 * The id of the Workspace the page shows. A page that uses it loads it first
 * (`loadCurrentWorkspace`), so it is only "" if that failed.
 */
export function useCurrentWorkspaceId(): string {
	return useWorkspaces().current?.id ?? "";
}
