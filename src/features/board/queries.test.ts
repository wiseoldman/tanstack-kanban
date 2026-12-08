// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";

import { type Db, openMemoryDb } from "#/db";

import { createBoard, listBoards } from "./queries";
import { board } from "./schema";

describe("Board queries", () => {
	let db: Db;

	beforeEach(async () => {
		db = await openMemoryDb();
	});

	it("lists no Boards in a fresh database", async () => {
		expect(await listBoards(db)).toEqual([]);
	});

	it("reads back a Board it created", async () => {
		const created = await createBoard(db, { name: "Home renovation" });

		const boards = await listBoards(db);

		expect(boards).toEqual([created]);
		expect(boards[0]).toMatchObject({ name: "Home renovation" });
		expect(boards[0]?.id).toEqual(expect.any(String));
		expect(boards[0]?.createdAt).toBeInstanceOf(Date);
	});

	it("lists Boards oldest first", async () => {
		// One statement gives every row the same `created_at` (`now()` is the
		// transaction's start time). Twenty rows make a lucky pass on a random
		// tiebreak about 1 in 20!.
		const names = Array.from({ length: 20 }, (_, i) => `Board ${i + 1}`);
		await db.insert(board).values(names.map((name) => ({ name })));

		const boards = await listBoards(db);

		expect(new Set(boards.map((b) => b.createdAt.getTime())).size).toBe(1);
		expect(boards.map((b) => b.name)).toEqual(names);
	});
});
