// @vitest-environment node
import { count } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it } from "vitest";

import { type Db, openMemoryDb } from "../src/db.ts";
import { user } from "../src/features/auth/schema.ts";
import { createBoard, listBoards } from "../src/features/board/queries.ts";
import { board, boardColumn } from "../src/features/board/schema.ts";
import { card } from "../src/features/cards/schema.ts";
import { cardLabel, label } from "../src/features/labels/schema.ts";
import { findBuiltinTemplate } from "../src/features/templates/builtin.ts";
import { readContents } from "../src/features/templates/queries.ts";
import { giveDemoBoards, SEED_USER, seed } from "./seed.ts";

const basic = findBuiltinTemplate("basic");
const software = findBuiltinTemplate("software-development");

/** The User's Boards, each with what it holds. */
async function boardsOf(db: Db, ownerId: string) {
	const boards = await listBoards(db, ownerId);
	return Promise.all(
		boards.map(async (b) => {
			const contents = await readContents(db, ownerId, { boardId: b.id });
			if (!contents) throw new Error(`No contents for Board ${b.name}`);
			return { name: b.name, ...contents };
		}),
	);
}

/** How many rows each table that a Board's copy writes to holds. */
async function rowCounts(db: Db) {
	const rows = async (table: PgTable) => {
		const [result] = await db.select({ n: count() }).from(table);
		return result?.n;
	};
	return {
		boards: await rows(board),
		columns: await rows(boardColumn),
		cards: await rows(card),
		labels: await rows(label),
		cardLabels: await rows(cardLabel),
	};
}

async function addUser(db: Db, id: string) {
	await db.insert(user).values({ id, name: id, email: `${id}@example.test` });
}

describe("seed", () => {
	let db: Db;

	beforeEach(async () => {
		db = await openMemoryDb();
	});

	it("creates the seed User, who owns the two demo Boards: one from Basic, one from Software Development", async () => {
		expect(await seed(db)).toBe(2);

		expect(SEED_USER.email).toBe("seed@example.test");
		const boards = await boardsOf(db, SEED_USER.id);
		expect(boards).toHaveLength(2);
		const columnNames = boards.map((b) => b.columns.map((c) => c.name));
		expect(columnNames).toContainEqual(
			basic?.contents.columns.map((c) => c.name),
		);
		expect(columnNames).toContainEqual(
			software?.contents.columns.map((c) => c.name),
		);
	});

	it("gives each demo Board Cards with and without Labels, and exactly one empty Column", async () => {
		await seed(db);

		for (const demo of await boardsOf(db, SEED_USER.id)) {
			const cards = demo.columns.flatMap((c) => c.cards);
			expect(
				cards.some((c) => (c.labelIds ?? []).length > 0),
				demo.name,
			).toBe(true);
			expect(
				cards.some((c) => (c.labelIds ?? []).length === 0),
				demo.name,
			).toBe(true);
			const empty = demo.columns.filter((c) => c.cards.length === 0);
			expect(empty, demo.name).toHaveLength(1);
		}
	});

	it("gives the Basic Board two Board Labels that its Template doesn't have", async () => {
		await seed(db);

		const basicColumns = basic?.contents.columns.map((c) => c.name);
		const boards = await boardsOf(db, SEED_USER.id);
		const fromBasic = boards.find(
			(b) =>
				JSON.stringify(b.columns.map((c) => c.name)) ===
				JSON.stringify(basicColumns),
		);
		const templateLabels = basic?.contents.labels.map((l) => l.name) ?? [];
		const added = fromBasic?.labels.filter(
			(l) => !templateLabels.includes(l.name),
		);
		expect(added).toHaveLength(2);
	});

	it("keeps the Software Development Template's Labels on its Board", async () => {
		await seed(db);

		const boards = await boardsOf(db, SEED_USER.id);
		const labelNames = boards.flatMap((b) => b.labels.map((l) => l.name));
		for (const templateLabel of software?.contents.labels ?? []) {
			expect(labelNames).toContain(templateLabel.name);
		}
	});

	it("inserts nothing when run a second time", async () => {
		expect(await seed(db)).toBe(2);
		const once = await rowCounts(db);
		const boards = await boardsOf(db, SEED_USER.id);

		expect(await seed(db)).toBe(0);

		expect(await rowCounts(db)).toEqual(once);
		expect(await boardsOf(db, SEED_USER.id)).toEqual(boards);
	});

	it("keeps Boards that are already there", async () => {
		await addUser(db, "ada");
		const mine = await createBoard(db, "ada", { name: "Mine" });

		await seed(db);

		expect(await listBoards(db, "ada")).toEqual([mine]);
		expect(await listBoards(db, SEED_USER.id)).toHaveLength(2);
	});
});

describe("giveDemoBoards", () => {
	let db: Db;

	beforeEach(async () => {
		db = await openMemoryDb();
		await seed(db);
		await addUser(db, "ada");
	});

	it("gives any User their own copy of the demo Boards, once", async () => {
		const seedBoards = await boardsOf(db, SEED_USER.id);

		expect(await giveDemoBoards(db, "ada")).toBe(2);
		expect(await giveDemoBoards(db, "ada")).toBe(0);

		const adas = await boardsOf(db, "ada");
		const strip = (boards: typeof adas) =>
			boards.map((b) => ({
				name: b.name,
				columns: b.columns.map((c) => ({
					name: c.name,
					cards: c.cards.map((x) => [x.title, (x.labelIds ?? []).length]),
				})),
				labels: b.labels.map((l) => [l.name, l.color]),
			}));
		expect(strip(adas)).toEqual(strip(seedBoards));
		expect(await boardsOf(db, SEED_USER.id)).toEqual(seedBoards);
	});

	it("tops up a User who has only one of the demo Boards", async () => {
		const [first] = await listBoards(db, SEED_USER.id);
		if (!first) throw new Error("No seed Board");
		await createBoard(db, "ada", { name: first.name });

		expect(await giveDemoBoards(db, "ada")).toBe(1);
		expect(await listBoards(db, "ada")).toHaveLength(2);
	});
});
