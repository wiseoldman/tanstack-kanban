import { asc } from "drizzle-orm";

// Relative `.ts` imports so Node can load this file directly, e.g. from the
// seed script (#17), which runs outside Vite.
import type { Db } from "../../db.ts";
import { type Board, board, type NewBoard } from "./schema.ts";

/** Every Board, oldest first. */
export function listBoards(db: Db): Promise<Board[]> {
	return db
		.select()
		.from(board)
		.orderBy(asc(board.createdAt), asc(board.createdSeq));
}

export async function createBoard(
	db: Db,
	values: Pick<NewBoard, "name">,
): Promise<Board> {
	const [created] = await db
		.insert(board)
		.values({ name: values.name })
		.returning();
	if (!created) throw new Error("Inserting a Board returned no row");
	return created;
}
