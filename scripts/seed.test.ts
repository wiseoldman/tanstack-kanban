// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";

import { type Db, openMemoryDb } from "../src/db.ts";
import { createBoard, listBoards } from "../src/features/board/queries.ts";
import { seed } from "./seed.ts";

describe("seed", () => {
	let db: Db;

	beforeEach(async () => {
		db = await openMemoryDb();
	});

	it("fills an empty database with the known fake Boards, in order", async () => {
		await seed(db);

		expect((await listBoards(db)).map((b) => b.name)).toEqual([
			"Getting started",
			"Home renovation",
			"Product launch",
		]);
	});

	it("changes nothing when run a second time", async () => {
		await seed(db);
		const once = await listBoards(db);

		await seed(db);

		expect(await listBoards(db)).toEqual(once);
	});

	it("keeps Boards that are already there", async () => {
		const mine = await createBoard(db, { name: "Mine" });

		await seed(db);

		expect(await listBoards(db)).toContainEqual(mine);
		expect(await listBoards(db)).toHaveLength(4);
	});
});
