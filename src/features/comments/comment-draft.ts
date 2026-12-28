import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { activityKey } from "#/features/activity/activity.query";
import { refresh } from "#/features/board/board-queries";
import { failureText } from "#/features/board/limits";

import { COMMENT_MAX_LENGTH, isBlankComment } from "./comment-text";
import { addCommentFn } from "./comments.functions";
import { keptForCard } from "./kept-for-card";

/** A comment being written on a Card. */
interface Draft {
	/** Markdown. */
	text: string;
	posting: boolean;
}

// Not in the box, so one outlives its Card's dialog or page.
const drafts = keptForCard<Draft>("comment-draft", {
	text: "",
	posting: false,
});

/** Whether the User wrote a comment on the Card and hasn't posted it. */
export const hasUnpostedComment = (client: QueryClient, cardId: string) =>
	!isBlankComment(drafts.read(client, cardId).text);

const canPost = ({ text, posting }: Draft) =>
	!posting && !isBlankComment(text) && text.length <= COMMENT_MAX_LENGTH;

/** The comment the User is writing on a Card, and what can be done with it. */
export function useCommentDraft(boardId: string, cardId: string) {
	const client = useQueryClient();
	const draft = drafts.useKept(cardId, (kept) => kept);

	/** Posts the text; a failure says so and leaves it in the box. */
	async function post() {
		// The latest, also when the last key and this came at once.
		const { text } = drafts.read(client, cardId);
		if (!canPost(drafts.read(client, cardId))) return;
		drafts.write(client, cardId, { text, posting: true });
		let failure: unknown;
		try {
			await addCommentFn({ data: { cardId, body: text } });
		} catch (error) {
			failure = error ?? new Error();
		}
		// Unless signing out has cleared it.
		if (drafts.has(client, cardId)) {
			const now = drafts.read(client, cardId).text;
			// What was typed on after it stays, without what is posted now.
			const left =
				!failure && now.startsWith(text)
					? now.slice(text.length).trimStart()
					: now;
			drafts.write(client, cardId, { text: left, posting: false });
		}
		if (failure) {
			toast.error(
				failureText(failure, "Couldn't post the comment. Try again."),
			);
		} else {
			await refresh(client, activityKey(boardId, cardId));
		}
	}

	return {
		text: draft.text,
		canPost: canPost(draft),
		setText: (text: string) =>
			drafts.write(client, cardId, { ...drafts.read(client, cardId), text }),
		post,
	};
}
