import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { useCallback, useSyncExternalStore } from "react";
import { toast } from "sonner";

import { activityKey } from "#/features/activity/activity.query";
import { refresh } from "#/features/board/board-queries";
import { failureText } from "#/features/board/limits";

import { COMMENT_MAX_LENGTH, isBlankComment } from "./comment-text";
import { addCommentFn } from "./comments.functions";

/** A comment being written on a Card. */
interface Draft {
	/** Markdown. */
	text: string;
	posting: boolean;
}

const NONE: Draft = { text: "", posting: false };

// The drafts are in the User's cache, not in the box, so one outlives its
// Card's dialog or page, and goes with the rest of the cache when the User
// signs out (query-client.ts). They are never on the server.
const DRAFTS_KEY = ["comment-draft"];
const draftKey = (cardId: string) => [...DRAFTS_KEY, cardId];

const read = (client: QueryClient, cardId: string): Draft =>
	client.getQueryData<Draft>(draftKey(cardId)) ?? NONE;

function write(client: QueryClient, cardId: string, draft: Draft) {
	// No query reads it, so it would otherwise be dropped after 5 minutes.
	client.setQueryDefaults(DRAFTS_KEY, { gcTime: Infinity });
	client.setQueryData<Draft>(draftKey(cardId), draft);
}

/** Whether the User wrote a comment on the Card and hasn't posted it. */
export const hasUnpostedComment = (client: QueryClient, cardId: string) =>
	!isBlankComment(read(client, cardId).text);

const canPost = ({ text, posting }: Draft) =>
	!posting && !isBlankComment(text) && text.length <= COMMENT_MAX_LENGTH;

/** The comment the User is writing on a Card, and what can be done with it. */
export function useCommentDraft(boardId: string, cardId: string) {
	const client = useQueryClient();
	const draft = useSyncExternalStore(
		useCallback(
			(onChange) => client.getQueryCache().subscribe(onChange),
			[client],
		),
		() => read(client, cardId),
		() => NONE,
	);

	/** Posts the text; a failure says so and leaves it in the box. */
	async function post() {
		// The latest, also when the last key and this came at once.
		const { text } = read(client, cardId);
		if (!canPost(read(client, cardId))) return;
		write(client, cardId, { text, posting: true });
		let failure: unknown;
		try {
			await addCommentFn({ data: { cardId, body: text } });
		} catch (error) {
			failure = error ?? new Error();
		}
		// Unless signing out has cleared it.
		if (client.getQueryData(draftKey(cardId))) {
			const now = read(client, cardId).text;
			// What was typed on after it stays, without what is posted now.
			const left =
				!failure && now.startsWith(text)
					? now.slice(text.length).trimStart()
					: now;
			write(client, cardId, { text: left, posting: false });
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
			write(client, cardId, { ...read(client, cardId), text }),
		post,
	};
}
