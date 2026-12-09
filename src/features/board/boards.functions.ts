import { createServerFn } from "@tanstack/react-start";

import { getDb } from "#/db";
import { requireUser } from "#/features/auth/auth.functions";
import { listCards } from "#/features/cards/queries";
import { listCardLabels, listLabels } from "#/features/labels/queries";

import {
	addColumn,
	createBoard,
	deleteBoard,
	deleteColumn,
	findBoard,
	listBoards,
	listColumns,
	moveColumn,
	renameBoard,
	renameColumn,
} from "./queries";

// Each one runs on the server, signed in only, and touches only the
// signed-in User's Boards. A write to something missing or someone else's
// rejects with "Not found", the same for both.

/** The User's Boards, newest first, for the `/` loader. */
export const getBoards = createServerFn({ method: "GET" })
	.middleware([requireUser])
	.handler(async ({ context }) => listBoards(await getDb(), context.user.id));

/**
 * One of the User's Boards with its Columns in order, its Cards (Column by
 * Column, in order, each with the ids of the Labels it carries) and its
 * Labels by name, for the board view, or null when it is missing or someone
 * else's.
 */
export const getBoard = createServerFn({ method: "GET" })
	.middleware([requireUser])
	.validator((input: { boardId: string }) => ({
		boardId: String(input.boardId),
	}))
	.handler(async ({ context, data }) => {
		const db = await getDb();
		const board = await findBoard(db, context.user.id, data.boardId);
		if (!board) return null;
		const [columns, cards, labels, cardLabels] = await Promise.all([
			listColumns(db, context.user.id, board.id),
			listCards(db, context.user.id, board.id),
			listLabels(db, context.user.id, board.id),
			listCardLabels(db, context.user.id, board.id),
		]);
		const labelIds = new Map<string, string[]>();
		for (const { cardId, labelId } of cardLabels) {
			labelIds.set(cardId, [...(labelIds.get(cardId) ?? []), labelId]);
		}
		return {
			board,
			columns,
			cards: cards.map((card) => ({
				...card,
				labelIds: labelIds.get(card.id) ?? [],
			})),
			labels,
		};
	});

/** Creates a blank Board for the User from the New dialog. */
export const createBoardFn = createServerFn({ method: "POST" })
	.middleware([requireUser])
	.validator((input: { name: string }) => ({ name: String(input.name) }))
	.handler(async ({ context, data }) =>
		createBoard(await getDb(), context.user.id, { name: data.name }),
	);

/** Renames the Board; the name follows the New dialog's rules. */
export const renameBoardFn = createServerFn({ method: "POST" })
	.middleware([requireUser])
	.validator((input: { boardId: string; name: string }) => ({
		boardId: String(input.boardId),
		name: String(input.name),
	}))
	.handler(async ({ context, data }) =>
		found(
			await renameBoard(await getDb(), context.user.id, data.boardId, {
				name: data.name,
			}),
		),
	);

/** Deletes the Board, its Columns and their Cards for good. */
export const deleteBoardFn = createServerFn({ method: "POST" })
	.middleware([requireUser])
	.validator((input: { boardId: string }) => ({
		boardId: String(input.boardId),
	}))
	.handler(async ({ context, data }) => {
		found(await deleteBoard(await getDb(), context.user.id, data.boardId));
	});

/** Adds a Column at the end of the Board. */
export const addColumnFn = createServerFn({ method: "POST" })
	.middleware([requireUser])
	.validator((input: { boardId: string; name: string }) => ({
		boardId: String(input.boardId),
		name: String(input.name),
	}))
	.handler(async ({ context, data }) =>
		found(
			await addColumn(await getDb(), context.user.id, data.boardId, {
				name: data.name,
			}),
		),
	);

/** Renames a Column on one of the User's Boards. */
export const renameColumnFn = createServerFn({ method: "POST" })
	.middleware([requireUser])
	.validator((input: { columnId: string; name: string }) => ({
		columnId: String(input.columnId),
		name: String(input.name),
	}))
	.handler(async ({ context, data }) =>
		found(
			await renameColumn(await getDb(), context.user.id, data.columnId, {
				name: data.name,
			}),
		),
	);

/** Deletes a Column for good, with its Cards. */
export const deleteColumnFn = createServerFn({ method: "POST" })
	.middleware([requireUser])
	.validator((input: { columnId: string }) => ({
		columnId: String(input.columnId),
	}))
	.handler(async ({ context, data }) => {
		found(await deleteColumn(await getDb(), context.user.id, data.columnId));
	});

/** Moves a Column to `toIndex` (from 0) among its Board's Columns. */
export const moveColumnFn = createServerFn({ method: "POST" })
	.middleware([requireUser])
	.validator((input: { columnId: string; toIndex: number }) => ({
		columnId: String(input.columnId),
		toIndex: Number(input.toIndex),
	}))
	.handler(async ({ context, data }) =>
		found(
			await moveColumn(
				await getDb(),
				context.user.id,
				data.columnId,
				data.toIndex,
			),
		),
	);

function found<T>(result: T | undefined | false): T {
	if (result === undefined || result === false) throw new Error("Not found");
	return result;
}
