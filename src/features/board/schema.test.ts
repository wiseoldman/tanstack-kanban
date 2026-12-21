// @vitest-environment node
import {
	cpSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterEach, describe, expect, it } from "vitest";

import { type Db, MIGRATIONS_FOLDER, openMemoryDb } from "#/db";

import { card } from "#/features/cards/schema";
import { boardKey } from "./board-key";
import { board } from "./schema";

const opened: { $client: { close(): Promise<void> } }[] = [];
const folders: string[] = [];
afterEach(async () => {
	await Promise.all(opened.splice(0).map((db) => db.$client.close()));
	for (const folder of folders.splice(0)) {
		rmSync(folder, { recursive: true, force: true });
	}
});

/** The migration that makes the Board owner required. */
const CONTRACT_MIGRATION = "0008_board_owner_required";
/** Postgres `not_null_violation`, which Drizzle wraps as the error's cause. */
const NOT_NULL = { cause: { code: "23502" } };

/** Inserts a Board with no owner straight in SQL, past the Drizzle types. */
function insertOwnerlessBoard(db: Db) {
	return db.execute(sql`INSERT INTO "board" ("name") VALUES ('Orphan')`);
}

/**
 * A copy of the migrations folder that stops before `tag`, standing in for a
 * database deployed by the release before that migration.
 */
function migrationsBefore(tag: string): string {
	const folder = mkdtempSync(join(tmpdir(), "kanban-migrations-"));
	folders.push(folder);
	cpSync(MIGRATIONS_FOLDER, folder, { recursive: true });
	const journalPath = join(folder, "meta", "_journal.json");
	const journal = JSON.parse(readFileSync(journalPath, "utf8"));
	const cut = journal.entries.findIndex((e: { tag: string }) => e.tag === tag);
	if (cut < 0) throw new Error(`No migration ${tag} in the journal`);
	journal.entries = journal.entries.slice(0, cut);
	writeFileSync(journalPath, JSON.stringify(journal));
	return folder;
}

describe("Board owner", () => {
	it("is required: the database refuses a Board without one", async () => {
		const db = await openMemoryDb();

		await expect(insertOwnerlessBoard(db)).rejects.toMatchObject(NOT_NULL);
	});

	it("can be made required on a database seeded by the release before", async () => {
		const client = drizzle();
		opened.push(client);
		const db = client as unknown as Db;
		await migrate(client, {
			migrationsFolder: migrationsBefore(CONTRACT_MIGRATION),
		});
		// Plain SQL, not today's seed: today's queries read columns that later
		// migrations add (#209), which that release's database doesn't have.
		await db.execute(
			sql`INSERT INTO "user" ("id", "name", "email") VALUES ('ada', 'Ada', 'ada@example.test')`,
		);
		await db.execute(
			sql`INSERT INTO "board" ("name", "owner_id") VALUES ('Garden', 'ada'), ('Home', 'ada')`,
		);

		await migrate(client, { migrationsFolder: MIGRATIONS_FOLDER });

		const owners = await db.select({ ownerId: board.ownerId }).from(board);
		expect(owners).toEqual([{ ownerId: "ada" }, { ownerId: "ada" }]);
		await expect(insertOwnerlessBoard(db)).rejects.toMatchObject(NOT_NULL);
	});
});

describe("Card identifiers backfill", () => {
	/** The migration that adds Board keys and Card numbers. */
	const EXPAND_MIGRATION = "0010_board_key_card_number";

	/** A database deployed by the release before keys, with plain SQL in it. */
	async function seededBeforeKeys(): Promise<{
		client: ReturnType<typeof drizzle>;
		db: Db;
	}> {
		const client = drizzle();
		opened.push(client);
		const db = client as unknown as Db;
		await migrate(client, {
			migrationsFolder: migrationsBefore(EXPAND_MIGRATION),
		});
		await db.execute(
			sql`INSERT INTO "user" ("id", "name", "email") VALUES ('ada', 'Ada', 'ada@example.test'), ('bob', 'Bob', 'bob@example.test')`,
		);
		return { client, db };
	}

	async function insertBoard(db: Db, owner: string, name: string) {
		const id = crypto.randomUUID();
		await db.execute(
			sql`INSERT INTO "board" ("id", "name", "owner_id") VALUES (${id}, ${name}, ${owner})`,
		);
		return id;
	}

	it("gives every Board a key by the same rules as new Boards", async () => {
		const { client, db } = await seededBeforeKeys();
		const names = [
			"Mobile app launch",
			"Groceries",
			"Été à Paris",
			"Front-end / back-end",
			"Покупки",
			"one two three four five six",
		];
		for (const name of names) await insertBoard(db, "ada", name);

		await migrate(client, { migrationsFolder: MIGRATIONS_FOLDER });

		const keys = await db
			.select({ name: board.name, key: board.key })
			.from(board)
			.orderBy(board.createdSeq);
		expect(keys).toEqual([
			{ name: "Mobile app launch", key: "MAL" },
			{ name: "Groceries", key: "GRO" },
			{ name: "Été à Paris", key: "EAP" },
			{ name: "Front-end / back-end", key: "FEBE" },
			{ name: "Покупки", key: "B1" },
			{ name: "one two three four five six", key: "OTTFF" },
		]);
		for (const { name, key } of keys) expect(key).toBe(boardKey(name, []));
	});

	it("adds a digit on a clash, older Board first, only within one User", async () => {
		const { client, db } = await seededBeforeKeys();
		await insertBoard(db, "ada", "Mobile app launch");
		await insertBoard(db, "ada", "Mobile app launch");
		await insertBoard(db, "ada", "Mail and letters");
		await insertBoard(db, "bob", "Mobile app launch");
		await insertBoard(db, "ada", "Покупки");
		await insertBoard(db, "ada", "Ёлка");

		await migrate(client, { migrationsFolder: MIGRATIONS_FOLDER });

		const keys = await db
			.select({ owner: board.ownerId, key: board.key })
			.from(board)
			.orderBy(board.createdSeq);
		expect(keys).toEqual([
			{ owner: "ada", key: "MAL" },
			{ owner: "ada", key: "MAL2" },
			{ owner: "ada", key: "MAL3" },
			{ owner: "bob", key: "MAL" },
			{ owner: "ada", key: "B1" },
			{ owner: "ada", key: "B2" },
		]);
	});

	it("numbers each Board's Cards from 1 in creation order and sets its counter", async () => {
		const { client, db } = await seededBeforeKeys();
		const garden = await insertBoard(db, "ada", "Garden");
		const home = await insertBoard(db, "ada", "Home");
		await db.execute(sql`INSERT INTO "board_column" ("id", "board_id", "name", "position") VALUES
			('00000000-0000-4000-8000-000000000001', ${garden}, 'To do', 'a0'),
			('00000000-0000-4000-8000-000000000002', ${garden}, 'Done', 'a1'),
			('00000000-0000-4000-8000-000000000003', ${home}, 'To do', 'a0')`);
		await db.execute(sql`INSERT INTO "card" ("column_id", "title", "position", "created_at") VALUES
			('00000000-0000-4000-8000-000000000002', 'Plant bulbs', 'a0', '2026-01-01'),
			('00000000-0000-4000-8000-000000000001', 'Buy seeds', 'a0', '2026-01-02'),
			('00000000-0000-4000-8000-000000000001', 'Water', 'a1', '2026-01-03'),
			('00000000-0000-4000-8000-000000000003', 'Paint', 'a0', '2026-01-01')`);

		await migrate(client, { migrationsFolder: MIGRATIONS_FOLDER });

		const cards = await db
			.select({ title: card.title, boardId: card.boardId, number: card.number })
			.from(card)
			.orderBy(card.title);
		expect(cards).toEqual([
			{ title: "Buy seeds", boardId: garden, number: 2 },
			{ title: "Paint", boardId: home, number: 1 },
			{ title: "Plant bulbs", boardId: garden, number: 1 },
			{ title: "Water", boardId: garden, number: 3 },
		]);
		const counters = await db
			.select({ name: board.name, last: board.lastCardNumber })
			.from(board)
			.orderBy(board.name);
		expect(counters).toEqual([
			{ name: "Garden", last: 3 },
			{ name: "Home", last: 1 },
		]);
	});
});
