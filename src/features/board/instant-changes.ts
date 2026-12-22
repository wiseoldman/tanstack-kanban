import {
	type QueryClient,
	type QueryKey,
	type UseSuspenseQueryOptions,
	useMutation,
	useQueryClient,
	useSuspenseQuery,
} from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { toast } from "sonner";

import { withCardMoved } from "#/features/cards/card-order";
import { moveCardFn } from "#/features/cards/cards.functions";
import { withLabelTicked } from "#/features/labels/label-ticks";
import {
	addCardLabelFn,
	removeCardLabelFn,
} from "#/features/labels/labels.functions";

import { refreshView, viewKey } from "./board-queries";
import { moveColumnFn } from "./boards.functions";
import { withColumnMoved } from "./column-order";
import type { Holder } from "./holder";

// The changes that show before they are saved: Card moves, Column moves and
// Label ticks. The cache holds only what the server has saved. A change not
// saved yet is a pending mutation, and the page shows the cache with those
// made on top, so a refresh can land at any time without undoing them.

/** The part of a Board or Template that instant changes change. */
interface Changeable {
	columns: ReadonlyArray<{ id: string }>;
	cards: ReadonlyArray<{
		id: string;
		columnId: string;
		labelIds: ReadonlyArray<string>;
	}>;
}

type InstantChange =
	| { kind: "column"; columnId: string; toIndex: number }
	| { kind: "card"; cardId: string; columnId: string; toIndex: number }
	| { kind: "tick"; cardId: string; labelId: string; on: boolean };

const MOVE_FAILED = {
	column: "Couldn't move the column, so it's back where it was.",
	card: "Couldn't move the card, so it's back where it was.",
};

/** `view` with the change made, or null when it changes nothing. */
function withChange<T extends Changeable>(
	view: T,
	change: InstantChange,
): T | null {
	if (change.kind === "column") {
		const { columnId, toIndex } = change;
		const columns = withColumnMoved(view.columns, columnId, toIndex);
		return columns && { ...view, columns };
	}
	const cards =
		change.kind === "card"
			? withCardMoved(
					view.cards,
					change.cardId,
					change.columnId,
					change.toIndex,
				)
			: withLabelTicked(view.cards, change.cardId, change.labelId, change.on);
	return cards && { ...view, cards };
}

function save(change: InstantChange): Promise<unknown> {
	switch (change.kind) {
		case "column": {
			const { columnId, toIndex } = change;
			return moveColumnFn({ data: { columnId, toIndex } });
		}
		case "card": {
			const { cardId, columnId, toIndex } = change;
			return moveCardFn({ data: { cardId, columnId, toIndex } });
		}
		case "tick": {
			const { cardId, labelId, on } = change;
			const saveTick = on ? addCardLabelFn : removeCardLabelFn;
			return saveTick({ data: { cardId, labelId } });
		}
	}
}

const changesKey = (key: QueryKey) => [...key, "instant-change"];

/** The changes to one Board or Template that aren't saved yet, oldest first. */
const unsaved = (queryClient: QueryClient, key: QueryKey) =>
	queryClient
		.getMutationCache()
		.findAll({ mutationKey: changesKey(key), status: "pending" });

/** `view` as the User should see it: with the unsaved changes made. */
function withUnsaved<T extends Changeable>(
	queryClient: QueryClient,
	key: QueryKey,
	view: T,
): T {
	return unsaved(queryClient, key).reduce(
		(shown, { state }) =>
			withChange(shown, state.variables as InstantChange) ?? shown,
		view,
	);
}

/**
 * What a Board's or Template's page shows: its cache entry with the changes
 * that are still being saved made on top, or null when it is gone.
 */
export function useView<T extends Changeable, Key extends QueryKey>(
	query: UseSuspenseQueryOptions<T | null, Error, T | null, Key>,
): T | null {
	const queryClient = useQueryClient();
	const { data } = useSuspenseQuery(query);
	// Not `useMutationState`: it tells React a moment later, and a dropped
	// Card would jump back for that moment.
	useSyncExternalStore(
		queryClient.getMutationCache().subscribe,
		() =>
			unsaved(queryClient, query.queryKey)
				.map((mutation) => mutation.mutationId)
				.join(),
		() => "",
	);
	return data && withUnsaved(queryClient, query.queryKey, data);
}

/**
 * Card moves, Column moves and Label ticks on one Board or Template. Each
 * shows at once in `useView`, and they save one at a time, in the order they
 * were made: a move is relative to what the one before it left.
 *
 * A failed move is undone, says so in a toast, and takes the later moves of
 * the same kind with it, unsaved, since they were made on top of it. A failed
 * tick rejects and is undone alone.
 */
export function useInstantChanges(holder: Holder) {
	const queryClient = useQueryClient();
	const key = viewKey(holder);

	const { mutate, mutateAsync } = useMutation({
		mutationKey: changesKey(key),
		// One scope: React Query runs its mutations one after another.
		scope: { id: changesKey(key).join("/") },
		mutationFn: save,
		onSuccess: (_, change) => {
			// Into the cache before it stops being unsaved, so it never flashes
			// back, whenever the refresh lands.
			queryClient.setQueryData<Changeable | null>(
				key,
				(view) => view && (withChange(view, change) ?? view),
			);
			void refreshView(queryClient, holder);
		},
		onError: (_, change) => {
			if (change.kind !== "tick") {
				dropWaiting(change.kind);
				toast.error(MOVE_FAILED[change.kind]);
			}
			// In case the server changed anyway.
			void refreshView(queryClient, holder);
		},
	});

	/** React Query would carry on with the moves made after a failed one. */
	function dropWaiting(kind: InstantChange["kind"]) {
		for (const mutation of unsaved(queryClient, key)) {
			const { kind: other } = mutation.state.variables as InstantChange;
			if (mutation.state.isPaused && other === kind) {
				queryClient.getMutationCache().remove(mutation);
			}
		}
	}

	/** Whether the change does anything to what is shown right now. */
	function changesShown(change: InstantChange): boolean {
		const view = queryClient.getQueryData<Changeable | null>(key);
		return (
			!!view && withChange(withUnsaved(queryClient, key, view), change) !== null
		);
	}

	function move(change: InstantChange) {
		if (changesShown(change)) mutate(change);
	}

	return {
		/** Moves a Column to `toIndex` among the Columns. */
		moveColumn: (columnId: string, toIndex: number) =>
			move({ kind: "column", columnId, toIndex }),
		/** Moves a Card to `toIndex` among the Cards of `columnId`. */
		moveCard: (cardId: string, columnId: string, toIndex: number) =>
			move({ kind: "card", cardId, columnId, toIndex }),
		/** Puts a Label on a Card, or takes it off. */
		tickLabel: async (cardId: string, labelId: string, on: boolean) => {
			const change: InstantChange = { kind: "tick", cardId, labelId, on };
			if (changesShown(change)) await mutateAsync(change);
		},
	};
}
