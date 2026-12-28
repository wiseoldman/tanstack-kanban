import {
	type ComponentProps,
	type ReactNode,
	useEffect,
	useRef,
	useState,
} from "react";

import { DescriptionBox } from "#/features/cards/DescriptionBox";

/**
 * The description's editor in a box of its own, to write or change a comment
 * in, with buttons under it. Ctrl or Cmd with Enter submits too. With
 * `onCancel`, Escape in it cancels, and only that: it closes neither the
 * dialog around it nor, while the / menu is open, more than that menu.
 */
export function CommentForm({
	onSubmit,
	onCancel,
	buttons,
	...box
}: Pick<
	ComponentProps<typeof DescriptionBox>,
	"label" | "value" | "saved" | "autoFocus" | "onChange" | "words"
> & {
	onSubmit: () => void;
	onCancel?: () => void;
	buttons: ReactNode;
}) {
	const form = useRef<HTMLFormElement>(null);

	// A phone's keyboard opens over what was just tapped: scroll all of the
	// box above it, the buttons included.
	useEffect(() => {
		const box = form.current;
		if (!box) return;
		function stayInView() {
			// Zooming in changes the viewport too, but covers nothing.
			if ((window.visualViewport?.scale ?? 1) > 1.01) return;
			if (!box?.contains(document.activeElement)) return;
			box.scrollIntoView({ block: "nearest" });
		}
		// A dialog gets lower a moment after the viewport does.
		const dialog = box.closest("[role=dialog]");
		const observer =
			typeof ResizeObserver === "undefined"
				? null
				: new ResizeObserver(stayInView);
		if (dialog) observer?.observe(dialog);
		window.visualViewport?.addEventListener("resize", stayInView);
		return () => {
			observer?.disconnect();
			window.visualViewport?.removeEventListener("resize", stayInView);
		};
	}, []);

	const [opened] = useState(box.autoFocus);
	useEffect(() => {
		// The editor scrolls to its text, but the buttons can be off the screen.
		if (opened) form.current?.scrollIntoView({ block: "nearest" });
	}, [opened]);

	useEffect(() => {
		if (!onCancel) return;
		function cancel(event: KeyboardEvent) {
			const box = form.current;
			if (event.key !== "Escape" || !box?.contains(event.target as Node)) {
				return;
			}
			if (box.querySelector("[data-menu-open]")) return;
			event.stopPropagation();
			// While composing, as in Japanese, it is for the word being typed.
			if (!event.isComposing) onCancel?.();
		}
		// Before the dialog, which listens on the document.
		window.addEventListener("keydown", cancel, { capture: true });
		return () =>
			window.removeEventListener("keydown", cancel, { capture: true });
	}, [onCancel]);

	return (
		<form
			ref={form}
			onSubmit={(event) => {
				event.preventDefault();
				onSubmit();
			}}
			className="flex flex-col gap-2 rounded-lg border border-input bg-background p-3 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50"
		>
			<DescriptionBox
				{...box}
				onSubmit={onSubmit}
				// Low enough for the buttons to fit above a phone's keyboard too.
				className="max-h-[30svh] min-h-12"
				surfaceClassName="bg-background"
			/>
			<div className="flex justify-end gap-2">{buttons}</div>
		</form>
	);
}
