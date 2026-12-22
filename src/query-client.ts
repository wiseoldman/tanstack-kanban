import { QueryClient } from "@tanstack/react-query";

/**
 * The cache for the User's server data (ADR 0005). `getRouter` makes one per
 * router, so one per server request: never share or export an instance.
 */
export function createQueryClient(): QueryClient {
	return new QueryClient({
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
}
