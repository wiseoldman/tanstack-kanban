// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";

import { type Db, openMemoryDb } from "#/db";
import { user } from "#/features/auth/schema";
import { addCard, listCards } from "#/features/cards/queries";
import { createTemplate } from "#/features/templates/queries";
import { defaultWorkspace } from "#/features/workspaces/queries";
import type { Holder } from "./holder";
import {
	addColumn,
	archiveBoard,
	changeBoardKey,
	createBoard,
	deleteBoard,
	deleteColumn,
	findBoard,
	listBoards,
	listBoardsWithCardCounts,
	listColumns,
	moveColumn,
	renameBoard,
	renameColumn,
	unarchiveBoard,
} from "./queries";
import { board, boardColumn } from "./schema";

async function addUser(db: Db, id: string): Promise<string> {
	await db.insert(user).values({ id, name: id, email: `${id}@example.test` });
	return id;
}

describe("Board queries", () => {
	let db: Db;
	let ada: string;
	let bob: string;

	beforeEach(async () => {
		db = await openMemoryDb();
		ada = await addUser(db, "ada");
		bob = await addUser(db, "bob");
	});

	it("lists no Boards in a fresh database", async () => {
		expect(await listBoards(db, ada)).toEqual([]);
	});

	it("reads back a Board it created, owned by its User", async () => {
		const created = await createBoard(db, ada, { name: "Home renovation" });

		const boards = await listBoards(db, ada);

		expect(boards).toEqual([created]);
		expect(boards[0]).toMatchObject({ name: "Home renovation", ownerId: ada });
		expect(boards[0]?.id).toEqual(expect.any(String));
		expect(boards[0]?.createdAt).toBeInstanceOf(Date);
	});

	it("never lists another User's Boards", async () => {
		await createBoard(db, ada, { name: "Ada's" });
		await createBoard(db, bob, { name: "Bob's" });

		expect((await listBoards(db, ada)).map((b) => b.name)).toEqual(["Ada's"]);
		expect((await listBoards(db, bob)).map((b) => b.name)).toEqual(["Bob's"]);
	});

	it("lists Boards newest first", async () => {
		// One statement gives every row the same `created_at` (`now()` is the
		// transaction's start time). Twenty rows make a lucky pass on a random
		// tiebreak about 1 in 20!.
		const names = Array.from({ length: 20 }, (_, i) => `Board ${i + 1}`);
		const { id: workspaceId } = await defaultWorkspace(db, ada);
		await db.insert(board).values(
			names.map((name, i) => ({
				name,
				ownerId: ada,
				workspaceId,
				key: `B${i + 1}`,
			})),
		);

		const boards = await listBoards(db, ada);

		expect(new Set(boards.map((b) => b.createdAt.getTime())).size).toBe(1);
		expect(boards.map((b) => b.name)).toEqual([...names].reverse());
	});

	it("allows two Boards with the same name", async () => {
		await createBoard(db, ada, { name: "Garden" });
		await createBoard(db, ada, { name: "Garden" });

		expect((await listBoards(db, ada)).map((b) => b.name)).toEqual([
			"Garden",
			"Garden",
		]);
	});

	it("trims the name and refuses a blank one", async () => {
		const created = await createBoard(db, ada, { name: "  Garden  " });

		expect(created.name).toBe("Garden");
		await expect(createBoard(db, ada, { name: "   " })).rejects.toThrow(
			"A Board needs a name",
		);
		expect(await listBoards(db, ada)).toHaveLength(1);
	});

	it("allows a name of up to 40 characters, after trimming", async () => {
		const forty = "x".repeat(40);

		const created = await createBoard(db, ada, { name: ` ${forty} ` });

		expect(created.name).toBe(forty);
		await expect(
			createBoard(db, ada, { name: "x".repeat(41) }),
		).rejects.toThrow("A Board name is at most 40 characters");
		expect(await listBoards(db, ada)).toHaveLength(1);
	});

	it("finds the User's own Board by id", async () => {
		const created = await createBoard(db, ada, { name: "Garden" });

		expect(await findBoard(db, ada, created.id)).toEqual(created);
	});

	it("treats another User's Board like a missing one", async () => {
		const bobs = await createBoard(db, bob, { name: "Bob's" });

		expect(await findBoard(db, ada, bobs.id)).toBeUndefined();
		expect(
			await findBoard(db, ada, "00000000-0000-4000-8000-00000000abcd"),
		).toBeUndefined();
	});

	it("finds nothing for an id that is not a Board id at all", async () => {
		expect(await findBoard(db, ada, "not-a-uuid")).toBeUndefined();
	});
});

describe("Column queries", () => {
	let db: Db;
	let ada: string;
	let bob: string;
	let garden: string;

	const names = async (boardId = garden, ownerId = ada) =>
		(await listColumns(db, ownerId, { boardId: boardId })).map((c) => c.name);

	beforeEach(async () => {
		db = await openMemoryDb();
		ada = await addUser(db, "ada");
		bob = await addUser(db, "bob");
		garden = (await createBoard(db, ada, { name: "Garden" })).id;
	});

	it("a new Board has no Columns", async () => {
		expect(await listColumns(db, ada, { boardId: garden })).toEqual([]);
	});

	it("adds Columns at the end, in the order they were added", async () => {
		const todo = await addColumn(
			db,
			ada,
			{ boardId: garden },
			{ name: "To do" },
		);
		await addColumn(db, ada, { boardId: garden }, { name: "Doing" });
		await addColumn(db, ada, { boardId: garden }, { name: "Done" });

		expect(todo).toMatchObject({ name: "To do", boardId: garden });
		expect(await names()).toEqual(["To do", "Doing", "Done"]);
	});

	it("adds Columns at the same time, both at the end", async () => {
		// Both read the same last position before either writes: the second
		// write meets the unique position and must try again, not fail.
		await Promise.all([
			addColumn(db, ada, { boardId: garden }, { name: "One" }),
			addColumn(db, ada, { boardId: garden }, { name: "Two" }),
			addColumn(db, ada, { boardId: garden }, { name: "Three" }),
		]);

		expect((await names()).sort()).toEqual(["One", "Three", "Two"]);
	});

	it("trims a Column's name and refuses a blank or too long one", async () => {
		await addColumn(db, ada, { boardId: garden }, { name: "  To do " });

		await expect(
			addColumn(db, ada, { boardId: garden }, { name: " " }),
		).rejects.toThrow("A Column needs a name");
		await expect(
			addColumn(db, ada, { boardId: garden }, { name: "x".repeat(41) }),
		).rejects.toThrow("A Column name is at most 40 characters");
		expect(await names()).toEqual(["To do"]);
	});

	it("never adds to, lists or changes another User's Columns", async () => {
		const todo = await addColumn(
			db,
			ada,
			{ boardId: garden },
			{ name: "To do" },
		);
		await addColumn(db, ada, { boardId: garden }, { name: "Done" });
		if (!todo) throw new Error("no Column");

		expect(await listColumns(db, bob, { boardId: garden })).toEqual([]);
		expect(
			await addColumn(db, bob, { boardId: garden }, { name: "Bob's" }),
		).toBeUndefined();
		expect(
			await renameColumn(db, bob, todo.id, { name: "Bob's" }),
		).toBeUndefined();
		expect(await moveColumn(db, bob, todo.id, 1)).toBeUndefined();
		expect(await deleteColumn(db, bob, todo.id)).toBe(false);

		expect(await names()).toEqual(["To do", "Done"]);
	});

	it("finds no Column, or Board, for ids that don't exist", async () => {
		const missing = "00000000-0000-4000-8000-00000000abcd";

		expect(await listColumns(db, ada, { boardId: "not-a-uuid" })).toEqual([]);
		expect(
			await addColumn(db, ada, { boardId: missing }, { name: "x" }),
		).toBeUndefined();
		expect(await renameColumn(db, ada, missing, { name: "x" })).toBeUndefined();
		expect(await moveColumn(db, ada, "not-a-uuid", 0)).toBeUndefined();
		expect(await deleteColumn(db, ada, missing)).toBe(false);
	});

	it("renames a Column, with the same name rules", async () => {
		const todo = await addColumn(
			db,
			ada,
			{ boardId: garden },
			{ name: "To do" },
		);
		if (!todo) throw new Error("no Column");

		const renamed = await renameColumn(db, ada, todo.id, { name: " Backlog " });

		expect(renamed).toMatchObject({ id: todo.id, name: "Backlog" });
		await expect(
			renameColumn(db, ada, todo.id, { name: "  " }),
		).rejects.toThrow("A Column needs a name");
		expect(await names()).toEqual(["Backlog"]);
	});

	it("deletes a Column and keeps the others in order", async () => {
		await addColumn(db, ada, { boardId: garden }, { name: "To do" });
		const doing = await addColumn(
			db,
			ada,
			{ boardId: garden },
			{ name: "Doing" },
		);
		await addColumn(db, ada, { boardId: garden }, { name: "Done" });
		if (!doing) throw new Error("no Column");

		expect(await deleteColumn(db, ada, doing.id)).toBe(true);

		expect(await names()).toEqual(["To do", "Done"]);
		expect(await deleteColumn(db, ada, doing.id)).toBe(false);
	});

	describe("moving", () => {
		const ids: Record<string, string> = {};

		beforeEach(async () => {
			for (const name of ["A", "B", "C", "D"]) {
				const column = await addColumn(db, ada, { boardId: garden }, { name });
				if (!column) throw new Error("no Column");
				ids[name] = column.id;
			}
		});

		const move = (name: string, toIndex: number) =>
			moveColumn(db, ada, ids[name] as string, toIndex);

		it("moves a Column to the start, the middle and the end", async () => {
			await move("C", 0);
			expect(await names()).toEqual(["C", "A", "B", "D"]);

			await move("D", 1);
			expect(await names()).toEqual(["C", "D", "A", "B"]);

			await move("C", 3);
			expect(await names()).toEqual(["D", "A", "B", "C"]);
		});

		it("clamps an index past either end", async () => {
			await move("A", 99);
			expect(await names()).toEqual(["B", "C", "D", "A"]);

			await move("A", -5);
			expect(await names()).toEqual(["A", "B", "C", "D"]);
		});

		it("rewrites only the moved Column", async () => {
			const before = await listColumns(db, ada, { boardId: garden });

			const moved = await move("D", 1);

			const after = await listColumns(db, ada, { boardId: garden });
			expect(after.map((c) => c.name)).toEqual(["A", "D", "B", "C"]);
			expect(after.filter((c) => c.name !== "D")).toEqual(
				before.filter((c) => c.name !== "D"),
			);
			expect(moved?.position).not.toBe(before[3]?.position);
		});

		it("keeps the order through many moves between the same two Columns", async () => {
			// Back and forth between A and B: each move needs a key between
			// two keys that are ever closer together.
			for (let i = 0; i < 30; i++) await move(i % 2 ? "C" : "D", 1);

			expect(await names()).toEqual(["A", "C", "D", "B"]);
		});

		it("moves two Columns to the same place at the same time", async () => {
			// Both pick the key between A and B; the second must try again.
			await Promise.all([move("C", 1), move("D", 1)]);

			const after = await names();
			expect(after.slice(0, 1)).toEqual(["A"]);
			expect(after.slice(1, 3).sort()).toEqual(["C", "D"]);
			expect(after.slice(3)).toEqual(["B"]);
		});

		it("adds after the last Column, however the Columns were moved", async () => {
			await move("D", 0);
			await addColumn(db, ada, { boardId: garden }, { name: "E" });

			expect(await names()).toEqual(["D", "A", "B", "C", "E"]);
		});
	});
});

describe("Board rename and delete", () => {
	let db: Db;
	let ada: string;
	let bob: string;

	beforeEach(async () => {
		db = await openMemoryDb();
		ada = await addUser(db, "ada");
		bob = await addUser(db, "bob");
	});

	it("renames the User's Board, with the name rules of a new one", async () => {
		const created = await createBoard(db, ada, { name: "Garden" });

		const renamed = await renameBoard(db, ada, created.id, {
			name: " Allotment ",
		});

		expect(renamed).toMatchObject({ id: created.id, name: "Allotment" });
		await expect(
			renameBoard(db, ada, created.id, { name: "x".repeat(41) }),
		).rejects.toThrow("A Board name is at most 40 characters");
		expect((await findBoard(db, ada, created.id))?.name).toBe("Allotment");
	});

	it("deletes the User's Board with its Columns", async () => {
		const garden = await createBoard(db, ada, { name: "Garden" });
		const kept = await createBoard(db, ada, { name: "Kept" });
		await addColumn(db, ada, { boardId: garden.id }, { name: "To do" });
		await addColumn(db, ada, { boardId: kept.id }, { name: "Kept column" });

		expect(await deleteBoard(db, ada, garden.id)).toBe(true);

		expect(await findBoard(db, ada, garden.id)).toBeUndefined();
		expect((await listBoards(db, ada)).map((b) => b.name)).toEqual(["Kept"]);
		// Read the table itself: with the Board gone, listColumns answers []
		// whether or not its Columns are left behind.
		const left = await db.select().from(boardColumn);
		expect(left.map((c) => c.name)).toEqual(["Kept column"]);
	});

	it("never renames or deletes another User's Board", async () => {
		const bobs = await createBoard(db, bob, { name: "Bob's" });

		expect(
			await renameBoard(db, ada, bobs.id, { name: "Mine" }),
		).toBeUndefined();
		expect(await deleteBoard(db, ada, bobs.id)).toBe(false);
		expect(await deleteBoard(db, ada, "not-a-uuid")).toBe(false);

		expect(await findBoard(db, bob, bobs.id)).toMatchObject({ name: "Bob's" });
	});
});

describe("Board keys", () => {
	let db: Db;
	let ada: string;
	let bob: string;

	beforeEach(async () => {
		db = await openMemoryDb();
		ada = await addUser(db, "ada");
		bob = await addUser(db, "bob");
	});

	it("gives a new Board a key from its name", async () => {
		const created = await createBoard(db, ada, { name: "Mobile app launch" });

		expect(created.key).toBe("MAL");
		expect((await findBoard(db, ada, created.id))?.key).toBe("MAL");
	});

	it("adds a digit when the User already has the key, archived Boards included", async () => {
		const first = await createBoard(db, ada, { name: "Mobile app launch" });
		await archiveBoard(db, ada, first.id);

		const second = await createBoard(db, ada, { name: "Mail and letters" });
		const third = await createBoard(db, ada, { name: "Mobile app launch" });

		expect([second.key, third.key]).toEqual(["MAL2", "MAL3"]);
	});

	it("only keeps keys unique per User", async () => {
		await createBoard(db, ada, { name: "Garden" });

		expect((await createBoard(db, bob, { name: "Garden" })).key).toBe("GAR");
	});

	it("gives Boards made at the same time different keys", async () => {
		const made = await Promise.all(
			[1, 2, 3].map(() => createBoard(db, ada, { name: "Garden" })),
		);

		expect(made.map((b) => b.key).sort()).toEqual(["GAR", "GAR2", "GAR3"]);
	});

	it("keeps the key when the Board is renamed", async () => {
		const created = await createBoard(db, ada, { name: "Garden" });

		const renamed = await renameBoard(db, ada, created.id, { name: "Home" });

		expect(renamed?.key).toBe("GAR");
	});
});

describe("Changing a Board's key", () => {
	let db: Db;
	let ada: string;
	let bob: string;

	beforeEach(async () => {
		db = await openMemoryDb();
		ada = await addUser(db, "ada");
		bob = await addUser(db, "bob");
	});

	it("changes the key, and with it every Card identifier on the Board", async () => {
		const garden = await createBoard(db, ada, { name: "Garden" });
		const column = await addColumn(
			db,
			ada,
			{ boardId: garden.id },
			{ name: "To do" },
		);
		await addCard(db, ada, column?.id ?? "", { title: "Dig" });
		await addCard(db, ada, column?.id ?? "", { title: "Plant" });

		const changed = await changeBoardKey(db, ada, garden.id, "YARD");

		expect(changed).toMatchObject({ board: { id: garden.id, key: "YARD" } });
		const cards = await listCards(db, ada, { boardId: garden.id });
		expect(cards.map((c) => c.identifier)).toEqual(["YARD-1", "YARD-2"]);
	});

	it("uppercases and trims the key it is given", async () => {
		const garden = await createBoard(db, ada, { name: "Garden" });

		const changed = await changeBoardKey(db, ada, garden.id, " yd2 ");

		expect(changed).toMatchObject({ board: { key: "YD2" } });
	});

	it.each([
		["too short", "Y"],
		["too long", "GARDEN"],
		["not A-Z or a digit", "GA-R"],
		["accented", "GÅR"],
		["blank", "  "],
	])("refuses a key that is %s, and keeps the old one", async (_, key) => {
		const garden = await createBoard(db, ada, { name: "Garden" });

		expect(await changeBoardKey(db, ada, garden.id, key)).toEqual({
			error: "invalid",
		});
		expect((await findBoard(db, ada, garden.id))?.key).toBe("GAR");
	});

	it("refuses a key another of the User's Boards has, archived ones included", async () => {
		const mail = await createBoard(db, ada, { name: "Mail" });
		await archiveBoard(db, ada, mail.id);
		const garden = await createBoard(db, ada, { name: "Garden" });

		expect(await changeBoardKey(db, ada, garden.id, "mai")).toEqual({
			error: "taken",
		});
		expect((await findBoard(db, ada, garden.id))?.key).toBe("GAR");
	});

	it("allows a key another User's Board has", async () => {
		await createBoard(db, bob, { name: "Yard" });
		const garden = await createBoard(db, ada, { name: "Garden" });

		expect(await changeBoardKey(db, ada, garden.id, "YAR")).toMatchObject({
			board: { key: "YAR" },
		});
	});

	it("saves the Board's own key again without a clash", async () => {
		const garden = await createBoard(db, ada, { name: "Garden" });

		expect(await changeBoardKey(db, ada, garden.id, "GAR")).toMatchObject({
			board: { key: "GAR" },
		});
	});

	it("changes an archived Board's key too", async () => {
		const garden = await createBoard(db, ada, { name: "Garden" });
		await archiveBoard(db, ada, garden.id);

		expect(await changeBoardKey(db, ada, garden.id, "YARD")).toMatchObject({
			board: { key: "YARD" },
		});
	});

	it("never changes another User's Board, which looks missing", async () => {
		const garden = await createBoard(db, ada, { name: "Garden" });

		expect(await changeBoardKey(db, bob, garden.id, "YARD")).toBeUndefined();
		expect(await changeBoardKey(db, bob, "not-a-uuid", "YARD")).toBeUndefined();
		expect((await findBoard(db, ada, garden.id))?.key).toBe("GAR");
	});

	it("leaves Templates alone: a Template's id is no Board", async () => {
		const template = await createTemplate(db, ada, { name: "Sprint" });

		expect(await changeBoardKey(db, ada, template.id, "SPR")).toBeUndefined();
	});
});

describe("Board list with Card counts", () => {
	let db: Db;
	let ada: string;
	let bob: string;

	beforeEach(async () => {
		db = await openMemoryDb();
		ada = await addUser(db, "ada");
		bob = await addUser(db, "bob");
	});

	/** A new Column's id on the Board or Template. */
	async function columnOn(owner: string, holder: Holder): Promise<string> {
		const column = await addColumn(db, owner, holder, { name: "To do" });
		if (!column) throw new Error("No Column added");
		return column.id;
	}

	async function addCards(owner: string, columnId: string, n: number) {
		for (let i = 1; i <= n; i++) {
			await addCard(db, owner, columnId, { title: `Card ${i}` });
		}
	}

	it("counts every Card on each Board, across its Columns, newest Board first", async () => {
		const garden = await createBoard(db, ada, { name: "Garden" });
		const todo = await columnOn(ada, { boardId: garden.id });
		const done = await columnOn(ada, { boardId: garden.id });
		await addCards(ada, todo, 2);
		await addCards(ada, done, 1);
		const home = await createBoard(db, ada, { name: "Home" });
		const homeTodo = await columnOn(ada, { boardId: home.id });
		await addCards(ada, homeTodo, 1);

		const boards = await listBoardsWithCardCounts(db, ada);

		expect(boards.map((b) => [b.name, b.cardCount])).toEqual([
			["Home", 1],
			["Garden", 3],
		]);
		expect(boards[1]).toEqual({ ...garden, lastCardNumber: 3, cardCount: 3 });
	});

	it("counts 0 for a Board with no Columns, and for one with only empty Columns", async () => {
		await createBoard(db, ada, { name: "Bare" });
		const empty = await createBoard(db, ada, { name: "Empty" });
		await addColumn(db, ada, { boardId: empty.id }, { name: "To do" });

		const boards = await listBoardsWithCardCounts(db, ada);

		expect(boards.map((b) => [b.name, b.cardCount])).toEqual([
			["Empty", 0],
			["Bare", 0],
		]);
	});

	it("never counts another User's Cards, or a Template's", async () => {
		const mine = await createBoard(db, ada, { name: "Mine" });
		const mineTodo = await columnOn(ada, { boardId: mine.id });
		await addCards(ada, mineTodo, 1);
		const theirs = await createBoard(db, bob, { name: "Theirs" });
		const theirsTodo = await columnOn(bob, { boardId: theirs.id });
		await addCards(bob, theirsTodo, 4);
		const template = await createTemplate(db, ada, { name: "Sprint" });
		const templateTodo = await columnOn(ada, { templateId: template.id });
		await addCards(ada, templateTodo, 5);

		expect(
			(await listBoardsWithCardCounts(db, ada)).map((b) => [
				b.name,
				b.cardCount,
			]),
		).toEqual([["Mine", 1]]);
		expect(
			(await listBoardsWithCardCounts(db, bob)).map((b) => [
				b.name,
				b.cardCount,
			]),
		).toEqual([["Theirs", 4]]);
	});
});

describe("Archiving Boards", () => {
	let db: Db;
	let ada: string;
	let bob: string;

	beforeEach(async () => {
		db = await openMemoryDb();
		ada = await addUser(db, "ada");
		bob = await addUser(db, "bob");
	});

	async function names(owner: string, archived?: boolean) {
		const boards = await listBoardsWithCardCounts(
			db,
			owner,
			archived === undefined ? undefined : { archived },
		);
		return boards.map((b) => b.name);
	}

	it("starts every Board active", async () => {
		const created = await createBoard(db, ada, { name: "Garden" });

		expect(created.archivedAt).toBeNull();
		expect(await names(ada)).toEqual(["Garden"]);
		expect(await names(ada, true)).toEqual([]);
	});

	it("moves an archived Board from the active list to the archived one", async () => {
		const garden = await createBoard(db, ada, { name: "Garden" });
		await createBoard(db, ada, { name: "Home" });

		const archived = await archiveBoard(db, ada, garden.id);

		expect(archived?.archivedAt).toBeInstanceOf(Date);
		expect(await names(ada)).toEqual(["Home"]);
		expect(await names(ada, false)).toEqual(["Home"]);
		expect(await names(ada, true)).toEqual(["Garden"]);
	});

	it("lists archived Boards newest first, with their Card counts", async () => {
		const garden = await createBoard(db, ada, { name: "Garden" });
		const column = await addColumn(
			db,
			ada,
			{ boardId: garden.id },
			{ name: "To do" },
		);
		if (!column) throw new Error("No Column added");
		await addCard(db, ada, column.id, { title: "Weed" });
		await addCard(db, ada, column.id, { title: "Mow" });
		const home = await createBoard(db, ada, { name: "Home" });
		await archiveBoard(db, ada, garden.id);
		await archiveBoard(db, ada, home.id);

		const boards = await listBoardsWithCardCounts(db, ada, { archived: true });

		expect(boards.map((b) => [b.name, b.cardCount])).toEqual([
			["Home", 0],
			["Garden", 2],
		]);
	});

	it("keeps the first archive time when archived again", async () => {
		const garden = await createBoard(db, ada, { name: "Garden" });
		const first = await archiveBoard(db, ada, garden.id);

		const again = await archiveBoard(db, ada, garden.id);

		expect(again?.archivedAt).toEqual(first?.archivedAt);
	});

	it("leaves an archived Board findable and editable", async () => {
		const garden = await createBoard(db, ada, { name: "Garden" });
		await archiveBoard(db, ada, garden.id);

		expect(await findBoard(db, ada, garden.id)).toMatchObject({
			name: "Garden",
		});
		expect(
			await renameBoard(db, ada, garden.id, { name: "Allotment" }),
		).toMatchObject({ name: "Allotment" });
		expect(
			await addColumn(db, ada, { boardId: garden.id }, { name: "To do" }),
		).toMatchObject({ name: "To do" });
	});

	it("never archives another User's Board, a missing one or a bad id", async () => {
		const bobs = await createBoard(db, bob, { name: "Bob's" });

		expect(await archiveBoard(db, ada, bobs.id)).toBeUndefined();
		expect(
			await archiveBoard(db, ada, "00000000-0000-4000-8000-000000000000"),
		).toBeUndefined();
		expect(await archiveBoard(db, ada, "not-a-uuid")).toBeUndefined();
		expect(await names(bob)).toEqual(["Bob's"]);
		expect(await names(bob, true)).toEqual([]);
	});

	it("never lists another User's archived Boards", async () => {
		const bobs = await createBoard(db, bob, { name: "Bob's" });
		await archiveBoard(db, bob, bobs.id);

		expect(await names(ada, true)).toEqual([]);
		expect(await names(bob, true)).toEqual(["Bob's"]);
	});

	it("moves an unarchived Board back from the archived list to the active one", async () => {
		const garden = await createBoard(db, ada, { name: "Garden" });
		await createBoard(db, ada, { name: "Home" });
		await archiveBoard(db, ada, garden.id);

		const unarchived = await unarchiveBoard(db, ada, garden.id);

		expect(unarchived).toMatchObject({ name: "Garden", archivedAt: null });
		expect(await names(ada)).toEqual(["Home", "Garden"]);
		expect(await names(ada, true)).toEqual([]);
	});

	it("leaves an active Board as it is when unarchived", async () => {
		const garden = await createBoard(db, ada, { name: "Garden" });

		expect(await unarchiveBoard(db, ada, garden.id)).toMatchObject({
			name: "Garden",
			archivedAt: null,
		});
		expect(await names(ada)).toEqual(["Garden"]);
	});

	it("never unarchives another User's Board, a missing one or a bad id", async () => {
		const bobs = await createBoard(db, bob, { name: "Bob's" });
		await archiveBoard(db, bob, bobs.id);

		expect(await unarchiveBoard(db, ada, bobs.id)).toBeUndefined();
		expect(
			await unarchiveBoard(db, ada, "00000000-0000-4000-8000-000000000000"),
		).toBeUndefined();
		expect(await unarchiveBoard(db, ada, "not-a-uuid")).toBeUndefined();
		expect(await names(bob)).toEqual([]);
		expect(await names(bob, true)).toEqual(["Bob's"]);
	});
});
