// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";

import { type Db, openMemoryDb } from "#/db";
import { user } from "#/features/auth/schema";

import { createBoard, findBoard, listBoards } from "./queries";
import { board } from "./schema";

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
		await db
			.insert(board)
			.values(names.map((name) => ({ name, ownerId: ada })));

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
