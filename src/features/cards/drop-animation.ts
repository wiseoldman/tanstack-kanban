import type { DropAnimation } from "@dnd-kit/core";
import { CSS } from "@dnd-kit/utilities";

/** How long a dropped Card takes to settle into its slot. */
const SETTLE_MS = 320;

/** Quick at first, then a long soft landing (ease-out-expo). */
const SETTLE_EASING = "cubic-bezier(0.16, 1, 0.3, 1)";

/**
 * The drop of a dragged Card (the board's DragOverlay): the Card in its new
 * place stays hidden while the lifted Card flies into that place, comes
 * upright and sinks back to the board's height (`.card-dropping` in
 * styles.css).
 * With reduced motion, pass `null` to the DragOverlay instead: the Card is
 * in its slot at once.
 */
export const settleDrop: DropAnimation = {
	duration: SETTLE_MS,
	easing: SETTLE_EASING,
	keyframes: ({ transform, dragOverlay }) => {
		// dnd-kit aims the drop by the lifted Card's on-screen box, which its
		// scale (and any lean) makes bigger than the Card, so the drop would
		// land half the difference off and then jump. Aim by the Card's own
		// size instead: its box shrinks back around its centre as it settles.
		const card = dragOverlay.node.firstElementChild;
		const { width, height } = dragOverlay.rect;
		const dx = card instanceof HTMLElement ? (width - card.offsetWidth) / 2 : 0;
		const dy =
			card instanceof HTMLElement ? (height - card.offsetHeight) / 2 : 0;
		return [
			{ transform: CSS.Transform.toString(transform.initial) },
			{
				transform: CSS.Transform.toString({
					...transform.final,
					x: transform.final.x - dx,
					y: transform.final.y - dy,
				}),
			},
		];
	},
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
		};
	},
};
