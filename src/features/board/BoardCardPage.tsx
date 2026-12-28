import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { CardActivity } from "#/features/activity/CardActivity";
import { CardNotFound, CardPage } from "#/features/cards/CardPage";
import { findCardByIdentifier } from "#/features/cards/card-identifier";
import { deleteCardFn } from "#/features/cards/cards.functions";
import { hasUnpostedComment } from "#/features/comments/comment-draft";
import { hasChangedComment } from "#/features/comments/comment-edits";

import { BoardNotFound } from "./BoardPage";
import { boardQuery } from "./board-queries";
import { useView } from "./instant-changes";
import { openCardActions } from "./open-card-actions";
import { useBoardActions } from "./use-board-actions";
import { usePageTitle } from "./use-page-title";

/**
 * The browser title of a Card's page; without a Card, it wasn't found, on a
 * missing Board too.
 */
export const cardPageTitle = (
	card: { identifier: string | null; title: string } | undefined,
) =>
	`${card ? `${card.identifier} ${card.title}` : "Card not found"} · TanStack Kanban`;

/**
 * The page of the Card `identifier` (any case) on a Board, wired to the
 * server through the Board's own cache entry, which its route has loaded.
 * `leave` goes to the Board once the Card is deleted, without asking about
 * unsaved text.
 */
export function BoardCardPage({
	boardId,
	identifier,
	leave,
}: {
	boardId: string;
	identifier: string;
	leave: () => Promise<void>;
}) {
	const queryClient = useQueryClient();
	const view = useView(boardQuery(boardId));
	const { actions, leaveAfter, refreshAll } = useBoardActions("board", {
		boardId,
	});
	const found = view && findCardByIdentifier(view.cards, identifier);
	/** Kept on screen until the Board is, when the cache no longer has it. */
	const [deleting, setDeleting] = useState<typeof found>();
	const card = found ?? deleting;
	usePageTitle(cardPageTitle(card ?? undefined));

	if (!view) return <BoardNotFound />;
	const board = { id: boardId, name: view.board.name };
	if (!card?.identifier) return <CardNotFound board={board} />;

	const cardId = card.id;
	const open = openCardActions(actions, view.cards, cardId);

	async function deleteCard() {
		setDeleting(card);
		try {
			await leaveAfter(() => deleteCardFn({ data: { cardId } }), leave);
		} catch (error) {
			setDeleting(undefined);
			// In case it was deleted elsewhere already.
			void refreshAll();
			throw error;
		}
	}

	return (
		<CardPage
			key={cardId}
			board={board}
			card={{ ...card, identifier: card.identifier }}
			columns={view.columns}
			labels={view.labels}
			actions={{ ...open.actions, delete: deleteCard }}
			labelActions={open.labelActions}
			activity={<CardActivity boardId={boardId} cardId={cardId} />}
			hasUnposted={() => hasUnpostedComment(queryClient, cardId)}
			hasChangedComment={() => hasChangedComment(queryClient, cardId)}
		/>
	);
}
