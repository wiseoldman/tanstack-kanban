import type { DropAnimation } from "@dnd-kit/core";
import { CSS } from "@dnd-kit/utilities";

/** How long a dropped Card takes to settle into its slot. */
const SETTLE_MS = 320;

/** Quick at first, then a long soft landing (ease-out-expo). */
const SETTLE_EASING = "cubic-bezier(0.16, 1, 0.3, 1)";

/**
 * The drop of a dragged Card (the board's DragOverlay): the Card in its new
 * place stays hidden while the lifted Card flies into that place, comes upright, sinks back to the
 * board's height (`.card-dropping` in styles.css), and the Card in the slot
 * then flashes once (`.card-landed`) so the eye finds where it went.
 * With reduced motion, pass `null` to the DragOverlay instead: the Card is
 * in its slot at once.
 */
export const settleDrop: DropAnimation = {
	duration: SETTLE_MS,
	easing: SETTLE_EASING,
	keyframes: ({ transform }) => [
		{ transform: CSS.Transform.toString(transform.initial) },
		{ transform: CSS.Transform.toString(transform.final) },
	],
	sideEffects: ({ active, dragOverlay }) => {
		const card = dragOverlay.node.firstElementChild;
		if (card instanceof HTMLElement) {
			card.classList.add("card-dropping");
			card.style.rotate = "";
		}
		// The drag is over, so the Card already stands in its new place: hide
		// it until the flying copy arrives, or there would be two of it.
		const landed = active.node;
		landed.style.opacity = "0";
		return () => {
			landed.style.opacity = "";
			landed.classList.add("card-landed");
			landed.addEventListener(
				"animationend",
				() => landed.classList.remove("card-landed"),
				{ once: true },
			);
		};
	},
};
