import { createServerFn } from "@tanstack/react-start";

import { getDb } from "#/db";
import { requireUser } from "#/features/auth/auth.functions";
import { defaultWorkspace } from "#/features/workspaces/queries";

import { type Holder, holderInput } from "./holder";
import {
	addColumn,
	archiveBoard,
	changeBoardKey,
	createBoard,
	deleteBoard,
	deleteColumn,
	findBoard,
	listBoardsWithCardCounts,
	moveColumn,
	renameBoard,
	renameColumn,
	unarchiveBoard,
} from "./queries";
import { readView } from "./view";

// Each one runs on the server, signed in only, and touches only the
// signed-in User's Boards, and the Columns of their Boards and Templates. A
// write to something missing or someone else's rejects with "Not found", the
// same for both.

/**
 * The User's active Boards, or with `archived` their archived ones, newest
 * first, each with its Card count, in one Workspace, for the `/` loader.
 */
export const getBoards = createServerFn({ method: "GET" })
	.middleware([requireUser])
	.validator((input: { workspaceId: string; archived?: boolean }) => ({
		workspaceId: String(input.workspaceId),
		archived: input.archived === true,
	}))
	.handler(async ({ context, data }) =>
		listBoardsWithCardCounts(await getDb(), context.user.id, data),
	);

/**
 * One of the User's Boards with its Columns in order, its Cards (Column by
 * Column, in order, each with the ids of the Labels it carries) and its
 * Labels by name, for the board view, or null when it is missing or someone
 * else's. `workspaceId` is the Workspace it counts as in.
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
		return {
			board,
			workspaceId:
				board.workspaceId ?? (await defaultWorkspace(db, context.user.id)).id,
			...(await readView(db, context.user.id, { boardId: board.id })),
		};
	});

/** Creates a blank Board in the Workspace the New dialog's page shows. */
export const createBoardFn = createServerFn({ method: "POST" })
	.middleware([requireUser])
	.validator((input: { name: string; workspaceId: string }) => ({
		name: String(input.name),
		workspaceId: String(input.workspaceId),
	}))
	.handler(async ({ context, data }) =>
		createBoard(await getDb(), context.user.id, data),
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

/**
 * Gives the Board a new key, which every Card identifier on it takes. A key
 * that isn't 2 to 5 of A-Z and 0-9, or that another of the User's Boards
 * has, saves nothing and comes back as `{ error }` for the dialog to show.
 */
export const changeBoardKeyFn = createServerFn({ method: "POST" })
	.middleware([requireUser])
	.validator((input: { boardId: string; key: string }) => ({
		boardId: String(input.boardId),
		key: String(input.key),
	}))
	.handler(async ({ context, data }) =>
		found(
			await changeBoardKey(
				await getDb(),
				context.user.id,
				data.boardId,
				data.key,
			),
		),
	);

/** Archives the Board: it leaves the Active list on `/`, and stays editable. */
export const archiveBoardFn = createServerFn({ method: "POST" })
	.middleware([requireUser])
	.validator((input: { boardId: string }) => ({
		boardId: String(input.boardId),
	}))
	.handler(async ({ context, data }) => {
		found(await archiveBoard(await getDb(), context.user.id, data.boardId));
	});

/** Unarchives the Board: it is back on the Active list on `/`. */
export const unarchiveBoardFn = createServerFn({ method: "POST" })
	.middleware([requireUser])
	.validator((input: { boardId: string }) => ({
		boardId: String(input.boardId),
	}))
	.handler(async ({ context, data }) => {
		found(await unarchiveBoard(await getDb(), context.user.id, data.boardId));
	});

/** Deletes the Board, its Columns and their Cards for good. */
export const deleteBoardFn = createServerFn({ method: "POST" })
	.middleware([requireUser])
	.validator((input: { boardId: string }) => ({
		boardId: String(input.boardId),
	}))
	.handler(async ({ context, data }) => {
		found(await deleteBoard(await getDb(), context.user.id, data.boardId));
	});

/** Adds a Column at the end of the Board, or of the Template. */
export const addColumnFn = createServerFn({ method: "POST" })
	.middleware([requireUser])
	.validator((input: Holder & { name: string }) => ({
		holder: holderInput(input),
		name: String(input.name),
	}))
	.handler(async ({ context, data }) =>
		found(
			await addColumn(await getDb(), context.user.id, data.holder, {
				name: data.name,
			}),
		),
	);

/** Renames a Column on one of the User's Boards or Templates. */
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

/** Moves a Column to `toIndex` (from 0) among its Board's or Template's Columns. */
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
