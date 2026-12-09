import { createServerFn } from "@tanstack/react-start";

import { getDb } from "#/db";
import { requireUser } from "#/features/auth/auth.functions";

import { createBoard, findBoard, listBoards } from "./queries";

// Each one runs on the server, signed in only, and touches only the
// signed-in User's Boards.

/** The User's Boards, newest first, for the `/` loader. */
export const getBoards = createServerFn({ method: "GET" })
	.middleware([requireUser])
	.handler(async ({ context }) => listBoards(await getDb(), context.user.id));

/** One of the User's Boards, or null when it is missing or someone else's. */
export const getBoard = createServerFn({ method: "GET" })
	.middleware([requireUser])
	.validator((input: { boardId: string }) => ({
		boardId: String(input.boardId),
	}))
	.handler(
		async ({ context, data }) =>
			(await findBoard(await getDb(), context.user.id, data.boardId)) ?? null,
	);

/** Creates a blank Board for the User from the New dialog. */
export const createBoardFn = createServerFn({ method: "POST" })
	.middleware([requireUser])
	.validator((input: { name: string }) => ({ name: String(input.name) }))
	.handler(async ({ context, data }) =>
		createBoard(await getDb(), context.user.id, { name: data.name }),
	);
