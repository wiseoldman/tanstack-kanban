import {
	and,
	asc,
	count,
	desc,
	eq,
	getTableColumns,
	isNotNull,
	isNull,
	sql,
} from "drizzle-orm";

// Relative `.ts` imports so Node can load this file directly, e.g. from the
// seed script (#17), which runs outside Vite.
import type { Db } from "../../db.ts";
import { card } from "../cards/schema.ts";
import { refuseNullCharacter } from "../errors/null-character.ts";
import { PlannedError } from "../errors/planned-error.ts";
import { inWorkspace, targetWorkspace } from "../workspaces/queries.ts";
import { boardKey, isBoardKey, normalizeBoardKey } from "./board-key.ts";
import { BOARD_NAME_MAX_LENGTH, COLUMN_NAME_MAX_LENGTH } from "./board-name.ts";
import {
	type Holder,
	heldBy,
	holderOf,
	isUuid,
	ownedBy,
	ownsHolder,
} from "./holder.ts";
import { checkHolderHasRoom, checkUserHasRoom } from "./limit-checks.ts";
import { keyBetween } from "./position.ts";
import {
	type Board,
	board,
	boardColumn,
	type Column,
	type NewBoard,
} from "./schema.ts";

// Every query takes the signed-in User's id and touches only that User's
// Boards, and the Columns of their Boards and Templates: another User's
// behaves exactly like a missing one.
//
// No query uses a transaction: Neon over HTTP has none. A write checks the
// Board is the User's first, then writes one statement.

/** The User's Boards, newest first. */
export function listBoards(db: Db, ownerId: string): Promise<Board[]> {
	return db
		.select()
		.from(board)
		.where(eq(board.ownerId, ownerId))
		.orderBy(desc(board.createdAt), desc(board.createdSeq));
}

/** A Board with the number of Cards on it, across all its Columns. */
export type BoardWithCardCount = Board & { cardCount: number };

/**
 * The User's active Boards, or with `archived` their archived ones, newest
 * first, each with its Card count, for `/`. With `workspaceId`, only those in
 * that Workspace.
 */
export async function listBoardsWithCardCounts(
	db: Db,
	ownerId: string,
	{
		archived = false,
		workspaceId,
	}: { archived?: boolean; workspaceId?: string } = {},
): Promise<BoardWithCardCount[]> {
	const held =
		workspaceId === undefined
			? undefined
			: await inWorkspace(db, ownerId, board.workspaceId, workspaceId);
	// Left joins keep Boards with no Columns or no Cards, at 0. Grouping by
	// the primary key lets Postgres select every Board column.
	return db
		.select({ ...getTableColumns(board), cardCount: count(card.id) })
		.from(board)
		.leftJoin(boardColumn, eq(boardColumn.boardId, board.id))
		.leftJoin(card, eq(card.columnId, boardColumn.id))
		.where(
			and(
				eq(board.ownerId, ownerId),
				held,
				archived ? isNotNull(board.archivedAt) : isNull(board.archivedAt),
			),
		)
		.groupBy(board.id)
		.orderBy(desc(board.createdAt), desc(board.createdSeq));
}

/** The User's Board with this id, or undefined if it is missing or not theirs. */
export async function findBoard(
	db: Db,
	ownerId: string,
	boardId: string,
): Promise<Board | undefined> {
	// The id comes from the URL: anything but a UUID would make Postgres throw.
	if (!isUuid(boardId)) return undefined;
	const [found] = await db
		.select()
		.from(board)
		.where(and(eq(board.id, boardId), eq(board.ownerId, ownerId)));
	return found;
}

/**
 * A new, blank Board owned by the User, in the Workspace `workspaceId` (their
 * oldest without one; `targetWorkspace`), with a Board key from its name
 * (`withNewBoardKey`). Names are trimmed and may repeat; blank ones, and
 * ones over BOARD_NAME_MAX_LENGTH, throw, and so does one Board more than
 * the User can have (limits.ts).
 */
export async function createBoard(
	db: Db,
	ownerId: string,
	values: Pick<NewBoard, "name"> & { workspaceId?: string },
): Promise<Board> {
	const name = boardName(values.name);
	const { id: workspaceId } = await targetWorkspace(
		db,
		ownerId,
		values.workspaceId,
	);
	await checkUserHasRoom(db, ownerId, "boards");
	const created = await withNewBoardKey(db, ownerId, name, async (key) => {
		const [inserted] = await db
			.insert(board)
			.values({ name, ownerId, workspaceId, key })
			.returning();
		return inserted;
	});
	if (!created) throw new Error("Inserting a Board returned no row");
	return created;
}

/**
 * Runs `insert`, which inserts a Board of the User's named `name` with the
 * key it is given: a key from `boardKey` that none of their Boards has,
 * archived ones included. When another insert takes that key in between
 * (two tabs), the unique key per owner refuses it, and it runs again with a
 * fresh one. Renaming a Board never changes its key.
 */
export async function withNewBoardKey<T>(
	db: Db,
	ownerId: string,
	name: string,
	insert: (key: string) => Promise<T>,
): Promise<T> {
	return retryOnUniqueClash([BOARD_KEY_CONSTRAINT], async () => {
		const taken = await db
			.select({ key: board.key })
			.from(board)
			.where(and(eq(board.ownerId, ownerId), isNotNull(board.key)));
		return insert(
			boardKey(
				name,
				taken.map((row) => row.key as string),
			),
		);
	});
}

/**
 * The User's Board renamed, or undefined when it is missing or not theirs.
 * Names follow `createBoard`'s rules.
 */
export async function renameBoard(
	db: Db,
	ownerId: string,
	boardId: string,
	values: { name: string },
): Promise<Board | undefined> {
	const name = boardName(values.name);
	if (!isUuid(boardId)) return undefined;
	const [renamed] = await db
		.update(board)
		.set({ name })
		.where(and(eq(board.id, boardId), eq(board.ownerId, ownerId)))
		.returning();
	return renamed;
}

/**
 * What changing a Board's key gives: the Board with its new key, or why
 * nothing was saved: the key isn't 2 to 5 of A-Z and 0-9 (`invalid`), or
 * another of the User's Boards, archived ones included, has it (`taken`).
 */
export type BoardKeyChange = { board: Board } | { error: "invalid" | "taken" };

/**
 * Gives the User's Board the key `raw`, trimmed and uppercased, or says why
 * it can't (`BoardKeyChange`); undefined when the Board is missing or not
 * theirs. Card identifiers are the key plus the Card's number, so every
 * Card on the Board takes the new key at once. Links with the old key stop
 * working: no redirect is kept.
 */
export async function changeBoardKey(
	db: Db,
	ownerId: string,
	boardId: string,
	raw: string,
): Promise<BoardKeyChange | undefined> {
	if (!isUuid(boardId)) return undefined;
	const key = normalizeBoardKey(raw);
	if (!isBoardKey(key)) {
		// Missing beats invalid, so another User learns nothing from the answer.
		return (await findBoard(db, ownerId, boardId))
			? { error: "invalid" }
			: undefined;
	}
	try {
		const [changed] = await db
			.update(board)
			.set({ key })
			.where(and(eq(board.id, boardId), eq(board.ownerId, ownerId)))
			.returning();
		return changed && { board: changed };
	} catch (error) {
		// The unique key per owner is what spots a clash, also with a Board
		// another tab is creating right now.
		if (uniqueClash(error, [BOARD_KEY_CONSTRAINT])) return { error: "taken" };
		throw error;
	}
}

/**
 * The User's Board archived, or undefined when it is missing or not theirs.
 * It leaves the active list but stays editable. Archiving it again keeps the
 * first archive time.
 */
export async function archiveBoard(
	db: Db,
	ownerId: string,
	boardId: string,
): Promise<Board | undefined> {
	if (!isUuid(boardId)) return undefined;
	const [archived] = await db
		.update(board)
		.set({ archivedAt: sql`coalesce(${board.archivedAt}, now())` })
		.where(and(eq(board.id, boardId), eq(board.ownerId, ownerId)))
		.returning();
	return archived;
}

/**
 * The User's Board back on the active list, or undefined when it is missing
 * or not theirs. An active Board stays as it is.
 */
export async function unarchiveBoard(
	db: Db,
	ownerId: string,
	boardId: string,
): Promise<Board | undefined> {
	if (!isUuid(boardId)) return undefined;
	const [unarchived] = await db
		.update(board)
		.set({ archivedAt: null })
		.where(and(eq(board.id, boardId), eq(board.ownerId, ownerId)))
		.returning();
	return unarchived;
}

/**
 * Deletes the User's Board for good, with its Columns and their Cards (the
 * foreign keys cascade), and says whether there was one to delete.
 */
export async function deleteBoard(
	db: Db,
	ownerId: string,
	boardId: string,
): Promise<boolean> {
	if (!isUuid(boardId)) return false;
	const deleted = await db
		.delete(board)
		.where(and(eq(board.id, boardId), eq(board.ownerId, ownerId)))
		.returning({ id: board.id });
	return deleted.length > 0;
}

/**
 * The Columns of a Board or Template in order: [] when it is missing or not
 * the User's.
 */
export async function listColumns(
	db: Db,
	ownerId: string,
	holder: Holder,
): Promise<Column[]> {
	if (!(await ownsHolder(db, ownerId, holder))) return [];
	return db
		.select()
		.from(boardColumn)
		.where(heldBy(boardColumn, holder))
		.orderBy(...columnOrder);
}

/**
 * A new Column at the end of the User's Board or Template, or undefined when
 * it is missing or not theirs. Names follow the Board's rules, with
 * COLUMN_NAME_MAX_LENGTH. Throws when it has as many as it can (limits.ts).
 */
export async function addColumn(
	db: Db,
	ownerId: string,
	holder: Holder,
	values: { name: string },
): Promise<Column | undefined> {
	const name = columnName(values.name);
	if (!(await ownsHolder(db, ownerId, holder))) return undefined;
	await checkHolderHasRoom(db, holder, "columns");
	return retryOnUniqueClash(POSITION_KEYS, async () => {
		const [last] = await db
			.select({ position: boardColumn.position })
			.from(boardColumn)
			.where(heldBy(boardColumn, holder))
			.orderBy(sql`${boardColumn.position} collate "C" desc`)
			.limit(1);
		const [created] = await db
			.insert(boardColumn)
			.values({
				...holder,
				name,
				position: keyBetween(last?.position ?? null, null),
			})
			.returning();
		return created;
	});
}

/**
 * The User's Column renamed, or undefined when it is missing or not theirs.
 * Names follow `addColumn`'s rules.
 */
export async function renameColumn(
	db: Db,
	ownerId: string,
	columnId: string,
	values: { name: string },
): Promise<Column | undefined> {
	const name = columnName(values.name);
	if (!isUuid(columnId)) return undefined;
	const [renamed] = await db
		.update(boardColumn)
		.set({ name })
		.where(ownedColumn(ownerId, columnId))
		.returning();
	return renamed;
}

/**
 * Deletes the User's Column, and says whether there was one to delete. Its
 * Cards go with it (the foreign key cascades).
 */
export async function deleteColumn(
	db: Db,
	ownerId: string,
	columnId: string,
): Promise<boolean> {
	if (!isUuid(columnId)) return false;
	const deleted = await db
		.delete(boardColumn)
		.where(ownedColumn(ownerId, columnId))
		.returning({ id: boardColumn.id });
	return deleted.length > 0;
}

/**
 * Moves the User's Column so it is at `toIndex` (from 0) among its Board's
 * or Template's Columns, clamped to the ends. Writes only the moved Column,
 * and nothing at all when it is already there. Undefined when it is missing
 * or not theirs.
 */
export async function moveColumn(
	db: Db,
	ownerId: string,
	columnId: string,
	toIndex: number,
): Promise<Column | undefined> {
	if (!isUuid(columnId)) return undefined;
	return retryOnUniqueClash(POSITION_KEYS, async () => {
		const [moved] = await db
			.select()
			.from(boardColumn)
			.where(ownedColumn(ownerId, columnId));
		if (!moved) return undefined;
		const others = (
			await db
				.select()
				.from(boardColumn)
				.where(heldBy(boardColumn, holderOf(moved)))
				.orderBy(...columnOrder)
		).filter((column) => column.id !== columnId);
		const at = Math.max(0, Math.min(Math.trunc(toIndex) || 0, others.length));
		const before = others[at - 1]?.position ?? null;
		const after = others[at]?.position ?? null;
		const inPlace =
			(before === null || before < moved.position) &&
			(after === null || moved.position < after);
		if (inPlace) return moved;
		const [updated] = await db
			.update(boardColumn)
			.set({ position: keyBetween(before, after) })
			.where(eq(boardColumn.id, columnId))
			.returning();
		return updated;
	});
}

/**
 * Runs `write`, a read of what is taken then a write of a free value,
 * again when another write took that value in between (two tabs, two quick
 * adds): with no transactions, a unique constraint, one of `constraints`,
 * is what catches the race, and a fresh read picks a free value. Column
 * and Card positions use it (a unique `(parent, position)`), and so do
 * Board keys (unique per owner).
 */
export async function retryOnUniqueClash<T>(
	constraints: ReadonlyArray<string>,
	write: () => Promise<T>,
): Promise<T> {
	const attempts = 5;
	for (let attempt = 1; ; attempt++) {
		try {
			return await write();
		} catch (error) {
			if (attempt >= attempts || !uniqueClash(error, constraints)) throw error;
		}
	}
}

/** True for a unique violation of one of `constraints`. */
function uniqueClash(
	error: unknown,
	constraints: ReadonlyArray<string>,
): boolean {
	// Drizzle wraps the driver's error, PGlite's and Neon's alike, in `cause`.
	for (let e: unknown = error; e instanceof Error; e = e.cause) {
		const { code, constraint: name } = e as {
			code?: string;
			constraint?: string;
		};
		if (code === "23505" && name !== undefined && constraints.includes(name)) {
			return true;
		}
	}
	return false;
}

/** Board keys are unique per owner. */
const BOARD_KEY_CONSTRAINT = "board_owner_id_key_key";

const POSITION_KEYS = [
	"board_column_board_id_position_key",
	"board_column_template_id_position_key",
];

/** The Column with this id, if it is on one of the User's Boards or Templates. */
function ownedColumn(ownerId: string, columnId: string) {
	return and(eq(boardColumn.id, columnId), ownedBy(boardColumn, ownerId));
}

// Byte order, whatever the database's default collation (position.ts). The
// id breaks a tie, which the unique constraint should make impossible.
const columnOrder = [
	sql`${boardColumn.position} collate "C"`,
	asc(boardColumn.id),
];

/** A Board's name as `createBoard` stores it: trimmed, and throws when blank or too long. */
export function boardName(raw: string): string {
	return cleanName(raw, "Board", BOARD_NAME_MAX_LENGTH);
}

function columnName(raw: string): string {
	return cleanName(raw, "Column", COLUMN_NAME_MAX_LENGTH);
}

/** Trimmed; throws when blank, longer than `max` or with a null character. */
export function cleanName(raw: string, what: string, max: number): string {
	const name = raw.trim();
	if (!name) throw new PlannedError(`A ${what} needs a name`);
	if (name.length > max) {
		throw new PlannedError(`A ${what} name is at most ${max} characters`);
	}
	refuseNullCharacter(name, `A ${what} name`);
	return name;
}
