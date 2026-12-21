import {
	type PointerEvent,
	type RefObject,
	useEffect,
	useRef,
	useState,
} from "react";

/**
 * What a press keeps doing what it does today on, instead of panning: Cards
 * and Column handles (buttons), the inline Column name (a button, then a
 * text field), links and other controls.
 */
const NOT_PANNABLE =
	"button, a[href], input, textarea, select, label, [contenteditable], [role='button']";

/** How far, in pixels, the mouse moves before a press becomes a pan. */
const PAN_THRESHOLD = 3;

/**
 * Whether a press on `target` starts a pan of `list`: it is empty board
 * space inside the list (between Columns, or a Column's own background and
 * header), not a control. A dialog opened from the list sits outside it,
 * though React passes its events up through the list.
 */
export function startsPan(target: EventTarget | null, list: Element): boolean {
	if (!(target instanceof Element) || !list.contains(target)) return false;
	const control = target.closest(NOT_PANNABLE);
	return control === null || !list.contains(control);
}

/**
 * Where the list scrolls to while panning: the Board moves with the
 * pointer, so dragging left scrolls it right. The browser keeps it within
 * the list's scroll range.
 */
export function pannedScrollLeft({
	startScrollLeft,
	startX,
	x,
}: {
	startScrollLeft: number;
	startX: number;
	x: number;
}): number {
	return startScrollLeft - (x - startX);
}

/** Whether `list` is wider inside than it shows, so it scrolls sideways. */
const overflows = (list: HTMLElement) => list.scrollWidth > list.clientWidth;

/** The parts of a pointer press the hook reads. */
type Press = Pick<
	PointerEvent<HTMLElement>,
	"target" | "clientX" | "button" | "pointerType" | "pointerId"
>;

/**
 * Drag-to-pan for a list that scrolls sideways (the Board's Columns): a
 * mouse press on empty space in it and a drag scroll it with the pointer.
 * Spread the returned props on the list element `ref` points to.
 *
 * `data-pan` is "ready" while the list overflows, for a grab cursor, and
 * "panning" during a pan, for a grabbing one; it is absent when there is
 * nothing to scroll or `enabled` is false. Touch and pen keep the browser's
 * own swipe scrolling, and other mouse buttons do what they do. A pan
 * selects no text, and the click that ends it reaches nothing.
 */
export function useDragToPan(
	ref: RefObject<HTMLElement | null>,
	{ enabled }: { enabled: boolean },
) {
	const [overflowing, setOverflowing] = useState(false);
	const [panning, setPanning] = useState(false);
	/** Ends the pan under way, if any: removes its listeners. */
	const endPan = useRef<(() => void) | undefined>(undefined);

	// The list overflows or stops overflowing as the window resizes, and as
	// Columns are added or removed. Anything else (a Column's width) is
	// caught when the pointer comes in.
	useEffect(() => {
		const list = ref.current;
		if (!enabled || !list) return;
		const check = () => setOverflowing(overflows(list));
		check();
		const resized =
			typeof ResizeObserver === "undefined" ? null : new ResizeObserver(check);
		resized?.observe(list);
		const changed = new MutationObserver(check);
		changed.observe(list, { childList: true });
		return () => {
			resized?.disconnect();
			changed.disconnect();
		};
	}, [ref, enabled]);

	useEffect(() => () => endPan.current?.(), []);

	/** Notes whether the list overflows now, and returns it. */
	function checkOverflow() {
		const list = ref.current;
		const overflowingNow = list !== null && overflows(list);
		setOverflowing(overflowingNow);
		return overflowingNow;
	}

	function onPointerDown(press: Press) {
		const list = ref.current;
		if (!enabled || !list) return;
		if (press.pointerType !== "mouse" || press.button !== 0) return;
		if (!startsPan(press.target, list)) return;
		if (!checkOverflow()) return;

		endPan.current?.();
		const startX = press.clientX;
		const startScrollLeft = list.scrollLeft;
		let moved = false;

		const onMove = (event: globalThis.PointerEvent) => {
			if (event.pointerId !== press.pointerId) return;
			// The button came up where no up event reached the page (outside
			// the window before the pan began, or after a context menu).
			if ((event.buttons & 1) === 0) {
				stop();
				return;
			}
			if (!moved) {
				if (Math.abs(event.clientX - startX) < PAN_THRESHOLD) return;
				moved = true;
				setPanning(true);
				window.getSelection()?.removeAllRanges();
				document.addEventListener("selectstart", noSelecting);
				// The list keeps the pointer, and with it the grabbing cursor,
				// wherever it goes, over Cards or outside the window.
				try {
					list.setPointerCapture?.(press.pointerId);
				} catch {
					// The pointer is already gone: the up event ends the pan.
				}
			}
			list.scrollLeft = pannedScrollLeft({
				startScrollLeft,
				startX,
				x: event.clientX,
			});
		};
		const noSelecting = (event: Event) => event.preventDefault();
		const onUp = (event: globalThis.PointerEvent) => {
			if (event.pointerId !== press.pointerId) return;
			stop();
			if (moved) swallowNextClick();
		};
		function stop() {
			window.removeEventListener("pointermove", onMove);
			window.removeEventListener("pointerup", onUp);
			window.removeEventListener("pointercancel", onUp);
			document.removeEventListener("selectstart", noSelecting);
			window.removeEventListener("contextmenu", stop);
			window.removeEventListener("blur", stop);
			endPan.current = undefined;
			setPanning(false);
		}

		window.addEventListener("pointermove", onMove);
		window.addEventListener("pointerup", onUp);
		window.addEventListener("pointercancel", onUp);
		// A context menu or another window takes the mouse-up for itself.
		window.addEventListener("contextmenu", stop);
		window.addEventListener("blur", stop);
		endPan.current = stop;
	}

	const panState =
		!enabled || !overflowing ? undefined : panning ? "panning" : "ready";

	return {
		onPointerDown,
		onPointerEnter: () => void checkOverflow(),
		"data-pan": panState,
	} as const;
}

/**
 * Stops the click the browser sends when the mouse is released after a pan,
 * so letting go over a Card doesn't open it. It comes straight after the up
 * event, if at all, so the guard lasts only until then.
 */
function swallowNextClick() {
	const swallow = (event: MouseEvent) => {
		event.stopPropagation();
		event.preventDefault();
	};
	window.addEventListener("click", swallow, { capture: true, once: true });
	setTimeout(() => window.removeEventListener("click", swallow, true), 0);
}
