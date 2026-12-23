import { useEffect, useRef } from "react";

/** Elements that may take focus, best first; missing ones are skipped. */
type FocusPlaces = ReadonlyArray<HTMLElement | null | undefined>;

/**
 * Sends focus back where it came from when a dialog without a button of its
 * own closes; Radix would leave it on `<body>`. The functions returned handle
 * the dialog's `onCloseAutoFocus`: focus goes to the first of the places for
 * that Card, or for that Column's Add card, that is on screen, or else to
 * `fallback`.
 *
 * The places are looked up after the page has rendered without the dialog, so
 * a Card that was moved or deleted is found where it is now. One whose change
 * is still being saved moves later: focus then follows it, until the User
 * presses a key or the pointer.
 */
export function useReturnFocus(places: {
	card: (cardId: string) => FocusPlaces;
	addCard: (columnId: string) => FocusPlaces;
	fallback: () => FocusPlaces;
}) {
	// The closing dialog holds on to the functions from its last render, which
	// would look for the Card where it was then.
	const latest = useRef(places);
	/** The Card focus follows, and the place that has focus for it. */
	const following = useRef<{ cardId: string; at: HTMLElement } | null>(null);

	function focusCard(cardId: string) {
		const { card, fallback } = latest.current;
		const at = focusFirst([...card(cardId), ...fallback()]);
		following.current = at && { cardId, at };
	}

	useEffect(() => {
		latest.current = places;
		if (!following.current) return;
		const { cardId, at } = following.current;
		if (!places.card(cardId).includes(at)) focusCard(cardId);
	});

	useEffect(() => {
		const stopFollowing = () => {
			following.current = null;
		};
		const options = { capture: true };
		document.addEventListener("keydown", stopFollowing, options);
		document.addEventListener("pointerdown", stopFollowing, options);
		return () => {
			document.removeEventListener("keydown", stopFollowing, options);
			document.removeEventListener("pointerdown", stopFollowing, options);
		};
	}, []);

	return {
		toCard(event: Event, cardId: string) {
			event.preventDefault();
			focusCard(cardId);
		},
		toAddCard(event: Event, columnId: string) {
			event.preventDefault();
			const { addCard, fallback } = latest.current;
			focusFirst([...addCard(columnId), ...fallback()]);
		},
	};
}

/** Focuses the first place that takes focus: a hidden one doesn't. */
function focusFirst(places: FocusPlaces): HTMLElement | null {
	for (const place of places) {
		place?.focus();
		if (place && document.activeElement === place) return place;
	}
	return null;
}
