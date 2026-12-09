import { and, desc, eq } from "drizzle-orm";

// Relative `.ts` imports so Node can load this file directly, e.g. from the
// seed script (#17), which runs outside Vite.
import type { Db } from "../../db.ts";
import { BOARD_NAME_MAX_LENGTH } from "./board-name.ts";
import { type Board, board, type NewBoard } from "./schema.ts";

// Every query takes the signed-in User's id and touches only that User's
// Boards: another User's Board behaves exactly like a missing one.

/** The User's Boards, newest first. */
export function listBoards(db: Db, ownerId: string): Promise<Board[]> {
	return db
		.select()
		.from(board)
		.where(eq(board.ownerId, ownerId))
		.orderBy(desc(board.createdAt), desc(board.createdSeq));
}

/** The User's Board with this id, or undefined if it is missing or not theirs. */
export async function findBoard(
	db: Db,
	ownerId: string,
	boardId: string,
): Promise<Board | undefined> {
	// The id comes from the URL: anything but a UUID would make Postgres throw.
	if (!UUID.test(boardId)) return undefined;
	const [found] = await db
		.select()
		.from(board)
		.where(and(eq(board.id, boardId), eq(board.ownerId, ownerId)));
	return found;
}

/**
 * A new, blank Board owned by the User. Names are trimmed and may repeat;
 * blank ones, and ones over BOARD_NAME_MAX_LENGTH, throw.
 */
export async function createBoard(
	db: Db,
	ownerId: string,
	values: Pick<NewBoard, "name">,
): Promise<Board> {
	const name = values.name.trim();
	if (!name) throw new Error("A Board needs a name");
	if (name.length > BOARD_NAME_MAX_LENGTH) {
		throw new Error(
			`A Board name is at most ${BOARD_NAME_MAX_LENGTH} characters`,
		);
	}
	const [created] = await db
		.insert(board)
		.values({ name, ownerId })
		.returning();
	if (!created) throw new Error("Inserting a Board returned no row");
	return created;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
