// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";

import { type Db, openMemoryDb } from "../src/db.ts";
import { user } from "../src/features/auth/schema.ts";
import { createBoard, listBoards } from "../src/features/board/queries.ts";
import { SEED_USER, seed } from "./seed.ts";

describe("seed", () => {
	let db: Db;

	beforeEach(async () => {
		db = await openMemoryDb();
	});

	it("creates the seed User, who owns the known fake Boards", async () => {
		await seed(db);

		expect(SEED_USER.email).toBe("seed@example.test");
		expect((await listBoards(db, SEED_USER.id)).map((b) => b.name)).toEqual([
			"Product launch",
			"Home renovation",
			"Getting started",
		]);
	});

	it("changes nothing when run a second time", async () => {
		expect(await seed(db)).toBe(3);
		const once = await listBoards(db, SEED_USER.id);

		expect(await seed(db)).toBe(0);

		expect(await listBoards(db, SEED_USER.id)).toEqual(once);
	});

	it("keeps Boards that are already there", async () => {
		await db
			.insert(user)
			.values({ id: "ada", name: "ada", email: "ada@example.test" });
		const mine = await createBoard(db, "ada", { name: "Mine" });

		await seed(db);

		expect(await listBoards(db, "ada")).toEqual([mine]);
		expect(await listBoards(db, SEED_USER.id)).toHaveLength(3);
	});
});
