import { type CSSProperties, useSyncExternalStore } from "react";

function onViewportChange(check: () => void) {
	const viewport = window.visualViewport;
	viewport?.addEventListener("resize", check);
	viewport?.addEventListener("scroll", check);
	return () => {
		viewport?.removeEventListener("resize", check);
		viewport?.removeEventListener("scroll", check);
	};
}

/** "top height" in pixels of what a keyboard leaves, or "" without one. */
function roomLeft(): string {
	const viewport = window.visualViewport;
	// Zoomed in, less is visible too, but nothing covers the page.
	if (!viewport || viewport.scale > 1.01) return "";
	if (window.innerHeight - viewport.height < 1) return "";
	return `${viewport.offsetTop} ${viewport.height}`;
}

/**
 * The style that keeps a centred dialog above a phone's keyboard, which covers
 * the page without changing `dvh`. Undefined while there is no keyboard.
 */
export function useRoomAboveKeyboard(): CSSProperties | undefined {
	const room = useSyncExternalStore(onViewportChange, roomLeft, () => "");
	if (!room) return undefined;
	const [top, height] = room.split(" ").map(Number);
	return { top: top + height / 2, maxHeight: `calc(${height}px - 2rem)` };
}
