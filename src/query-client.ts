import { QueryClient } from "@tanstack/react-query";
import type { AnyRouter } from "@tanstack/react-router";

import { SIGN_IN_PATH } from "#/features/auth/guard";

/** Whose data the cache holds: a User id. Kept in it, so the server's is sent along. */
const CACHED_USER_KEY = ["cached-user-id"];

/**
 * The cache for the User's server data (ADR 0005). `getRouter` makes one per
 * router, so one per server request: never share or export an instance.
 */
export function createQueryClient(): QueryClient {
	const queryClient = new QueryClient({
		defaultOptions: {
			queries: {
				// Fresh this long; after that, opening the page or coming back to
				// the tab fetches again.
				staleTime: 30_000,
				// "always": offline, fail at once instead of waiting for the
				// connection, which is the default.
				networkMode: "always",
				// Changes wait for the refetch after them, so a failing one must
				// not keep them waiting through retries. The page keeps what it
				// has, and the next visit or return to the tab tries again.
				retry: false,
			},
			mutations: { networkMode: "always" },
		},
	});
	// Nothing on a page reads it, so it would otherwise be dropped after 5 minutes.
	queryClient.setQueryDefaults(CACHED_USER_KEY, { gcTime: Infinity });
	return queryClient;
}

/**
 * Notes that `userId` is signed in, and clears the cache if it held someone
 * else's data: they signed in from another tab, so this one never signed out.
 */
export function keepCacheFor(queryClient: QueryClient, userId: string): void {
	const cached = queryClient.getQueryData<string>(CACHED_USER_KEY);
	if (cached !== undefined && cached !== userId) queryClient.clear();
	queryClient.setQueryData(CACHED_USER_KEY, userId);
}

/**
 * Shows the sign-in page once the User is signed out, and clears their data
 * from the cache so the next User in this browser never sees it. Clearing
 * waits until their page is gone, or that page would fetch again.
 */
export async function leaveSignedOut(
	router: AnyRouter,
	queryClient: QueryClient,
): Promise<void> {
	await router.navigate({ to: SIGN_IN_PATH });
	queryClient.clear();
	await router.invalidate();
}
