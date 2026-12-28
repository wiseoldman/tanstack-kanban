import { useEffect, useRef } from "react";

import { Button } from "#/components/ui/button";
import { DescriptionBox } from "#/features/cards/DescriptionBox";

import { useCommentDraft } from "./comment-draft";

const WORDS = {
	placeholder: "Write a comment…",
	plainPlaceholder: "Write a comment…",
	shorten: "Shorten the comment to post it.",
};

/**
 * Where the User writes a comment on a Card: the description's editor, with a
 * Comment button. Ctrl or Cmd with Enter posts too. What isn't posted is there
 * again when the Card is next opened.
 */
export function CommentBox({
	boardId,
	cardId,
}: {
	boardId: string;
	cardId: string;
}) {
	const { text, canPost, setText, post } = useCommentDraft(boardId, cardId);
	const form = useRef<HTMLFormElement>(null);

	// A phone's keyboard opens over what was just tapped: scroll all of the
	// box above it, the button included.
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

	return (
		<form
			ref={form}
			onSubmit={(event) => {
				event.preventDefault();
				void post();
			}}
			className="flex flex-col gap-2 rounded-lg border border-input bg-background p-3 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50"
		>
			<DescriptionBox
				label="Write a comment"
				value={text}
				onChange={setText}
				onSubmit={() => void post()}
				words={WORDS}
				// Low enough for the button to fit above a phone's keyboard too.
				className="max-h-[30svh] min-h-12"
				surfaceClassName="bg-background"
			/>
			<Button
				type="submit"
				size="sm"
				// Not `disabled`, which would drop the focus once it is posted.
				aria-disabled={!canPost}
				className="self-end aria-disabled:opacity-50"
			>
				Comment
			</Button>
		</form>
	);
}
