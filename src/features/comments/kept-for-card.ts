import type { QueryClient } from "@tanstack/react-query";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useSyncExternalStore } from "react";

/**
 * Something the browser remembers for each Card, `none` until it is written.
 * It is in the User's cache, not in a component, so it outlives the one that
 * shows it, and goes with the rest of the cache when the User signs out
 * (query-client.ts). It is never on the server.
 */
export function keptForCard<T>(name: string, none: T) {
	const keyOf = (cardId: string) => [name, cardId];
	const has = (client: QueryClient, cardId: string) =>
		client.getQueryData(keyOf(cardId)) !== undefined;
	const read = (client: QueryClient, cardId: string): T =>
		client.getQueryData<T>(keyOf(cardId)) ?? none;

	return {
		has,
		read,
		write(client: QueryClient, cardId: string, value: T) {
			// No query reads it, so it would otherwise be dropped after 5 minutes.
			client.setQueryDefaults([name], { gcTime: Infinity });
			client.setQueryData<T>(keyOf(cardId), value);
		},
		clear(client: QueryClient, cardId: string) {
			client.removeQueries({ queryKey: keyOf(cardId), exact: true });
		},
		/** What `select` takes from it, kept up to date: the same value each time it is the same. */
		useKept<S>(cardId: string, select: (value: T) => S): S {
			const client = useQueryClient();
			return useSyncExternalStore(
				useCallback(
					(onChange) => client.getQueryCache().subscribe(onChange),
					[client],
				),
				() => select(read(client, cardId)),
				() => select(none),
			);
		},
	};
}
