import { useRef, useState } from "react";

interface Labelled {
	id: string;
	labelIds: ReadonlyArray<string>;
}

/** The last tick or untick made of one box, shown over the server's. */
interface LabelPick {
	cardId: string;
	labelId: string;
	on: boolean;
}

/** Picks shown before the page holds them. */
interface Optimistic<T> {
	/** By Card and Label: a later pick of the same box replaces it. */
	picks: ReadonlyMap<string, LabelPick>;
	/**
	 * Set once every save is done: the `cards` the page held then. The picks
	 * stay on screen until `cards` changes from it, because the saved Labels
	 * can reach the page a render after the save resolves.
	 */
	settledOn?: ReadonlyArray<T>;
}

/**
 * The Cards with the Labels the User has ticked while the ticks are saved. A
 * tick or untick shows at once (optimistic), and `persist` saves them one at a
 * time, in the order they were made, so the server ends on the last one.
 *
 * A failed save rejects `pick`'s promise and rolls back that box alone, to
 * what the server holds, unless it was ticked again since: the later save
 * decides then. The other picks are independent of it and are still saved.
 *
 * `persist` should save, then reload `cards`, and reject without reloading.
 */
export function usePickedLabels<T extends Labelled>(
	cards: ReadonlyArray<T>,
	persist: (cardId: string, labelId: string, on: boolean) => Promise<void>,
): {
	cards: ReadonlyArray<T>;
	pick: (cardId: string, labelId: string, on: boolean) => Promise<void>;
} {
	const [optimistic, setOptimistic] = useState<Optimistic<T> | null>(null);
	const current =
		optimistic !== null &&
		(optimistic.settledOn === undefined || optimistic.settledOn === cards)
			? optimistic
			: null;
	// The latest `cards`, for the callbacks below, which outlive a render.
	const latest = useRef(cards);
	latest.current = cards;
	/** The last save in line: the next one starts after it. */
	const queue = useRef<Promise<unknown>>(Promise.resolve());
	const pending = useRef(0);

	function pick(cardId: string, labelId: string, on: boolean): Promise<void> {
		const key = `${cardId} ${labelId}`;
		const made: LabelPick = { cardId, labelId, on };
		setOptimistic((previous) => {
			// Picks the page has caught up with since are dropped.
			const kept =
				previous === null ||
				(previous.settledOn !== undefined &&
					previous.settledOn !== latest.current)
					? []
					: previous.picks;
			return { picks: new Map(kept).set(key, made) };
		});
		pending.current++;
		const save = queue.current
			.then(() => persist(cardId, labelId, on))
			.catch((error: unknown) => {
				setOptimistic((previous) => {
					if (previous?.picks.get(key) !== made) return previous;
					const picks = new Map(previous.picks);
					picks.delete(key);
					return { ...previous, picks };
				});
				throw error;
			})
			.finally(() => {
				pending.current--;
				if (pending.current > 0) return;
				const settledOn = latest.current;
				setOptimistic((previous) =>
					previous === null || alreadyHeld(settledOn, previous.picks)
						? null
						: { ...previous, settledOn },
				);
			});
		queue.current = save.catch(() => {});
		return save;
	}

	return { cards: current ? withPicks(cards, current.picks) : cards, pick };
}

/** Whether every pick is already so on `cards`. */
function alreadyHeld(
	cards: ReadonlyArray<Labelled>,
	picks: ReadonlyMap<string, LabelPick>,
): boolean {
	return [...picks.values()].every(
		({ cardId, labelId, on }) =>
			cards.find((card) => card.id === cardId)?.labelIds.includes(labelId) ===
			on,
	);
}

function withPicks<T extends Labelled>(
	cards: ReadonlyArray<T>,
	picks: ReadonlyMap<string, LabelPick>,
): ReadonlyArray<T> {
	return cards.map((card) => {
		let labelIds = card.labelIds;
		for (const { cardId, labelId, on } of picks.values()) {
			if (cardId !== card.id || labelIds.includes(labelId) === on) continue;
			labelIds = on
				? [...labelIds, labelId]
				: labelIds.filter((id) => id !== labelId);
		}
		return labelIds === card.labelIds ? card : { ...card, labelIds };
	});
}
