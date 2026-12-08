// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";

import { type Db, openMemoryDb } from "#/db";

import { createBoard, listBoards } from "./queries";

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
		await createBoard(db, { name: "First" });
		await createBoard(db, { name: "Second" });

		expect((await listBoards(db)).map((board) => board.name)).toEqual([
			"First",
			"Second",
		]);
	});
});
