import {
	type InfiniteData,
	type QueryClient,
	useQueryClient,
} from "@tanstack/react-query";
import { toast } from "sonner";

import { activityKey } from "#/features/activity/activity.query";
import type {
	ActivityLine,
	ActivityPage,
} from "#/features/activity/activity-line";
import { refresh } from "#/features/board/board-queries";

import {
	COMMENT_MAX_LENGTH,
	cleanComment,
	isBlankComment,
} from "./comment-text";
import { deleteCommentFn, editCommentFn } from "./comments.functions";
import { keptForCard } from "./kept-for-card";

/** The comments on a Card that are being edited: any number at once. */
interface Edits {
	/** Each as it was when its edit started. */
	lines: ReadonlyArray<ActivityLine>;
	/** What is in their boxes, in Markdown, by id. */
	texts: Readonly<Record<string, string>>;
	/** The ids of those being saved. */
	saving: ReadonlyArray<string>;
}

// Not in the boxes, so a change outlives a switch to the Activity tab.
const edits = keptForCard<Edits>("comment-edits", {
	lines: [],
	texts: {},
	saving: [],
});

const without = <T>(list: ReadonlyArray<T>, item: T) =>
	list.filter((each) => each !== item);

/** Shows the comment in a box, to change it. */
export function startEdit(
	client: QueryClient,
	cardId: string,
	line: ActivityLine,
) {
	const now = edits.read(client, cardId);
	edits.write(client, cardId, {
		...now,
		lines: [...now.lines, line],
		texts: { ...now.texts, [line.id]: line.to ?? "" },
	});
}

function endEdit(client: QueryClient, cardId: string, id: string) {
	const now = edits.read(client, cardId);
	const { [id]: _, ...texts } = now.texts;
	edits.write(client, cardId, {
		lines: now.lines.filter((line) => line.id !== id),
		texts,
		saving: without(now.saving, id),
	});
}

/** Closes every box, and loses what was changed in them. */
export const dropEdits = (client: QueryClient, cardId: string) =>
	edits.clear(client, cardId);

const isChanged = (line: ActivityLine, text: string) =>
	cleanComment(text) !== line.to;

/** Whether a comment on the Card was changed in its box and isn't saved. */
export function hasChangedComment(client: QueryClient, cardId: string) {
	const { lines, texts } = edits.read(client, cardId);
	return lines.some((line) => isChanged(line, texts[line.id] ?? ""));
}

/** The comments being edited; the same list until one starts or ends. */
export const useEditedLines = (cardId: string) =>
	edits.useKept(cardId, ({ lines }) => lines);

/** The edit of one comment, and what can be done with it. */
export function useCommentEdit(boardId: string, cardId: string, id: string) {
	const client = useQueryClient();
	const text = edits.useKept(cardId, ({ texts }) => texts[id] ?? "");
	const saving = edits.useKept(cardId, ({ saving }) => saving.includes(id));
	const line = edits.useKept(cardId, ({ lines }) =>
		lines.find((each) => each.id === id),
	);

	/**
	 * Saves the text and closes the box; a failure says so and leaves it open.
	 * Without a change it only closes.
	 */
	async function save() {
		// The latest, also when the last key and this came at once.
		const now = edits.read(client, cardId);
		const sent = now.texts[id];
		const before = now.lines.find((each) => each.id === id);
		if (sent === undefined || !before || now.saving.includes(id)) return;
		if (!isChanged(before, sent)) return endEdit(client, cardId, id);
		if (!canSave(sent)) return;
		edits.write(client, cardId, { ...now, saving: [...now.saving, id] });
		const body = cleanComment(sent);
		try {
			await editCommentFn({ data: { commentId: id, body } });
		} catch {
			const after = edits.read(client, cardId);
			if (after.saving.includes(id)) {
				const saving = without(after.saving, id);
				edits.write(client, cardId, { ...after, saving });
			}
			toast.error("Couldn't save the comment. Try again.");
			return;
		}
		const saved = { to: body, edited: true };
		changeInLists(client, boardId, cardId, id, saved);
		const after = edits.read(client, cardId);
		if (after.texts[id] === sent) {
			endEdit(client, cardId, id);
		} else if (after.saving.includes(id)) {
			// Typed on meanwhile: that is a change to what is saved now.
			edits.write(client, cardId, {
				...after,
				lines: after.lines.map((each) =>
					each.id === id ? { ...each, ...saved } : each,
				),
				saving: without(after.saving, id),
			});
		}
		await refresh(client, activityKey(boardId, cardId));
	}

	return {
		text,
		/** The text as it is saved. */
		saved: line?.to ?? "",
		saving,
		canSave: !saving && canSave(text),
		setText(text: string) {
			const now = edits.read(client, cardId);
			if (!(id in now.texts)) return;
			edits.write(client, cardId, {
				...now,
				texts: { ...now.texts, [id]: text },
			});
		},
		save,
		/** Not while it is being saved: that can't be taken back. */
		cancel() {
			if (edits.read(client, cardId).saving.includes(id)) return;
			endEdit(client, cardId, id);
		},
	};
}

const canSave = (text: string) =>
	!isBlankComment(text) && cleanComment(text).length <= COMMENT_MAX_LENGTH;

/** The ids of the comments being deleted. */
const deleting = new Set<string>();

/** Deletes a comment for good; a failure says so and leaves it there. */
export async function deleteCommentOrSay(
	client: QueryClient,
	boardId: string,
	cardId: string,
	id: string,
) {
	// A second try would fail once the first has deleted it.
	if (deleting.has(id)) return;
	deleting.add(id);
	try {
		await deleteCommentFn({ data: { commentId: id } });
		changeInLists(client, boardId, cardId, id, null);
		// It may have been opened meanwhile, which would keep it in the list.
		if (id in edits.read(client, cardId).texts) endEdit(client, cardId, id);
	} catch {
		toast.error("Couldn't delete the comment. Try again.");
	} finally {
		deleting.delete(id);
	}
	// After a failure too, in case it was deleted elsewhere already.
	await refresh(client, activityKey(boardId, cardId));
}

/**
 * Changes a comment in every loaded list of its Card, or with null takes it
 * out, so that it doesn't show as it was until the lists are refreshed.
 */
function changeInLists(
	client: QueryClient,
	boardId: string,
	cardId: string,
	id: string,
	change: Partial<ActivityLine> | null,
) {
	client.setQueriesData<InfiniteData<ActivityPage>>(
		{ queryKey: activityKey(boardId, cardId) },
		(data) =>
			data && {
				...data,
				pages: data.pages.map((page) => ({
					...page,
					lines: page.lines.flatMap((line) =>
						line.id !== id ? line : change ? { ...line, ...change } : [],
					),
				})),
			},
	);
}
