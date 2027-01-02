// @vitest-environment node
import { count, eq } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { type Db, openMemoryDb } from "../src/db.ts";
import { createAuth, getSessionUser } from "../src/features/auth/auth.ts";
import {
	latestLinkFor,
	type OutboxEntry,
} from "../src/features/auth/outbox.ts";
import { user } from "../src/features/auth/schema.ts";
import { outboxSender } from "../src/features/auth/sender.ts";
import { createBoard, listBoards } from "../src/features/board/queries.ts";
import { board, boardColumn } from "../src/features/board/schema.ts";
import { card } from "../src/features/cards/schema.ts";
import { cardLabel, label } from "../src/features/labels/schema.ts";
import { findBuiltinTemplate } from "../src/features/templates/builtin.ts";
import { readContents } from "../src/features/templates/queries.ts";
import { defaultWorkspace } from "../src/features/workspaces/queries.ts";
import { workspace } from "../src/features/workspaces/schema.ts";
import { giveDemoBoards, SEED_USER, seed, seedPreviewTester } from "./seed.ts";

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

/** The User's Workspaces, and the ids of the ones their Boards are in. */
async function workspacesOf(db: Db, ownerId: string) {
	const owned = await db
		.select()
		.from(workspace)
		.where(eq(workspace.ownerId, ownerId));
	const boards = await listBoards(db, ownerId);
	return {
		names: owned.map((w) => w.name),
		boardsAreIn: new Set(boards.map((b) => b.workspaceId)),
		ids: new Set(owned.map((w) => w.id)),
	};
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

/** How many Labels a Card carries. */
const labelCount = (c: { labelIds?: ReadonlyArray<string> }) =>
	(c.labelIds ?? []).length;

/** The Board among `boards` that has this built-in Template's Columns. */
function boardFrom<B extends { columns: ReadonlyArray<{ name: string }> }>(
	boards: ReadonlyArray<B>,
	templateId: string,
): B | undefined {
	const names = (columns: ReadonlyArray<{ name: string }>) =>
		columns.map((c) => c.name).join("|");
	const template = findBuiltinTemplate(templateId);
	if (!template) throw new Error(`No built-in Template ${templateId}`);
	return boards.find(
		(b) => names(b.columns) === names(template.contents.columns),
	);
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
		expect(boardFrom(boards, "basic")).toBeDefined();
		expect(boardFrom(boards, "software-development")).toBeDefined();
	});

	it("puts the seed User's demo Boards in their Personal Workspace", async () => {
		await seed(db);

		const { names, boardsAreIn, ids } = await workspacesOf(db, SEED_USER.id);
		expect(names).toEqual(["Personal"]);
		expect(boardsAreIn).toEqual(ids);
	});

	it("gives each demo Board Cards with and without Labels, and exactly one empty Column", async () => {
		await seed(db);

		for (const demo of await boardsOf(db, SEED_USER.id)) {
			const cards = demo.columns.flatMap((c) => c.cards);
			expect(
				cards.some((c) => labelCount(c) > 0),
				demo.name,
			).toBe(true);
			expect(
				cards.some((c) => labelCount(c) === 0),
				demo.name,
			).toBe(true);
			const empty = demo.columns.filter((c) => c.cards.length === 0);
			expect(empty, demo.name).toHaveLength(1);
		}
	});

	it("fills Mobile app launch for the README's screenshots, all but Code Review", async () => {
		await seed(db);

		const boards = await boardsOf(db, SEED_USER.id);
		const launch = boards.find((b) => b.name === "Mobile app launch");
		expect(launch?.columns.map((c) => [c.name, c.cards.length])).toEqual([
			["Backlog", 6],
			["To Do", 5],
			["In Progress", 4],
			["Code Review", 0],
			["Done", 6],
		]);
	});

	it("gives no two Cards on a demo Board the same title, which their due dates go by", async () => {
		await seed(db);

		for (const demo of await boardsOf(db, SEED_USER.id)) {
			const titles = demo.columns.flatMap((c) => c.cards).map((c) => c.title);
			expect(new Set(titles).size, demo.name).toBe(titles.length);
		}
	});

	it("gives the Basic Board two Board Labels that its Template doesn't have", async () => {
		await seed(db);

		const fromBasic = boardFrom(await boardsOf(db, SEED_USER.id), "basic");
		const templateLabels =
			findBuiltinTemplate("basic")?.contents.labels.map((l) => l.name) ?? [];
		const added = fromBasic?.labels.filter(
			(l) => !templateLabels.includes(l.name),
		);
		expect(added).toHaveLength(2);
	});

	it("keeps the Software Development Template's Labels on its Board", async () => {
		await seed(db);

		const id = "software-development";
		const fromSoftware = boardFrom(await boardsOf(db, SEED_USER.id), id);
		const labelNames = fromSoftware?.labels.map((l) => l.name);
		for (const templateLabel of findBuiltinTemplate(id)?.contents.labels ??
			[]) {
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

	it("removes the empty Boards an earlier seed gave the seed User", async () => {
		await db.insert(user).values(SEED_USER);
		await db.insert(board).values({
			id: "00000000-0000-4000-8000-000000000001",
			name: "Getting started",
			ownerId: SEED_USER.id,
			workspaceId: (await defaultWorkspace(db, SEED_USER.id)).id,
			key: "GS",
		});

		await seed(db);

		const names = (await listBoards(db, SEED_USER.id)).map((b) => b.name);
		expect(names).not.toContain("Getting started");
		expect(names).toHaveLength(2);
	});

	it("keeps Boards that are already there", async () => {
		await addUser(db, "ada");
		const mine = await createBoard(db, "ada", { name: "Mine" });

		await seed(db);

		expect(await listBoards(db, "ada")).toEqual([mine]);
		expect(await listBoards(db, SEED_USER.id)).toHaveLength(2);
	});
});

describe("giveDemoBoards' due dates", () => {
	/** The due dates of every Card on each of the User's Boards. */
	async function dueDates(db: Db, ownerId: string) {
		const boards = await listBoards(db, ownerId);
		return Promise.all(
			boards.map(async ({ id }) => {
				const cards = await db.select().from(card).where(eq(card.boardId, id));
				return cards.map((c) => c.dueOn);
			}),
		);
	}

	// The first and last days of a month too: the Cards due before or after
	// may then all fall in another month.
	it.each(["2026-12-01", "2026-12-22", "2026-12-31"])(
		"seeded on %s, each Board has a Card due that day, one overdue and one to come",
		async (day) => {
			const db = await openMemoryDb();
			await addUser(db, "ada");

			await giveDemoBoards(db, "ada", new Date(`${day}T12:00`));

			const boards = await dueDates(db, "ada");
			expect(boards).toHaveLength(2);
			for (const dates of boards) {
				expect(dates).toContain(day);
				expect(dates.some((date) => date !== null && date < day)).toBe(true);
				expect(dates.some((date) => date !== null && date > day)).toBe(true);
				expect(dates).toContain(null);
			}
		},
	);

	it("stay as they are when seeded again later", async () => {
		const db = await openMemoryDb();
		await addUser(db, "ada");
		await giveDemoBoards(db, "ada", new Date("2026-12-22T12:00"));
		const before = await dueDates(db, "ada");

		await giveDemoBoards(db, "ada", new Date("2027-02-01T12:00"));

		expect(await dueDates(db, "ada")).toEqual(before);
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
		const comparable = (boards: typeof adas) =>
			boards.map((b) => ({
				name: b.name,
				columns: b.columns.map((c) => ({
					name: c.name,
					cards: c.cards.map((each) => [each.title, labelCount(each)]),
				})),
				labels: b.labels.map((l) => [l.name, l.color]),
			}));
		expect(comparable(adas)).toEqual(comparable(seedBoards));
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

describe("seedPreviewTester", () => {
	let db: Db;

	afterEach(() => {
		vi.restoreAllMocks();
	});

	beforeEach(async () => {
		db = await openMemoryDb();
	});

	/** The Users with this email. */
	const usersWith = (email: string) =>
		db.select().from(user).where(eq(user.email, email));

	it("creates a verified tester User who owns the two demo Boards", async () => {
		expect(await seedPreviewTester(db, "tester@example.test")).toEqual({
			createdUser: true,
			boards: 2,
		});

		const [tester] = await usersWith("tester@example.test");
		expect(tester).toMatchObject({ name: "tester", emailVerified: true });
		const boards = await boardsOf(db, tester?.id ?? "");
		expect(boardFrom(boards, "basic")).toBeDefined();
		expect(boardFrom(boards, "software-development")).toBeDefined();
	});

	it("puts the tester's demo Boards in their Personal Workspace", async () => {
		await seedPreviewTester(db, "tester@example.test");
		const [tester] = await usersWith("tester@example.test");

		const { names, boardsAreIn, ids } = await workspacesOf(
			db,
			tester?.id ?? "",
		);
		expect(names).toEqual(["Personal"]);
		expect(boardsAreIn).toEqual(ids);
	});

	it("adds nothing on a second run", async () => {
		await seedPreviewTester(db, "tester@example.test");
		const once = await rowCounts(db);

		expect(await seedPreviewTester(db, "tester@example.test")).toEqual({
			createdUser: false,
			boards: 0,
		});

		expect(await rowCounts(db)).toEqual(once);
		expect(await usersWith("tester@example.test")).toHaveLength(1);
	});

	it("gives nothing to a tester User who signed in before", async () => {
		await addUser(db, "tester");

		expect(await seedPreviewTester(db, "tester@example.test")).toEqual({
			createdUser: false,
			boards: 0,
		});
		expect(await listBoards(db, "tester")).toEqual([]);
	});

	it("leaves the tester's edits alone: a deleted, renamed or emptied demo Board stays that way", async () => {
		await seedPreviewTester(db, "tester@example.test");
		const [tester] = await usersWith("tester@example.test");
		const testerId = tester?.id ?? "";
		const [emptied, deleted] = await listBoards(db, testerId);
		if (!emptied || !deleted) throw new Error("No demo Boards");
		await db.delete(board).where(eq(board.id, deleted.id));
		await db.delete(boardColumn).where(eq(boardColumn.boardId, emptied.id));
		const before = await boardsOf(db, testerId);

		expect(await seedPreviewTester(db, "tester@example.test")).toEqual({
			createdUser: false,
			boards: 0,
		});

		expect(await boardsOf(db, testerId)).toEqual(before);
	});

	it("matches the email the way the tester sign-in does: trimmed, any case", async () => {
		await seedPreviewTester(db, "  Tester@Example.TEST ");

		expect(await usersWith("tester@example.test")).toHaveLength(1);
	});

	it("creates the same User the tester's magic-link sign-in then signs in as", async () => {
		const sent: OutboxEntry[] = [];
		const auth = createAuth({
			db,
			secret: "test-secret-0123456789abcdefghijklmnop",
			baseURL: "http://localhost:3000",
			sender: outboxSender(sent),
		});
		vi.spyOn(console, "log").mockImplementation(() => {});
		await seedPreviewTester(db, "tester@example.test");
		const [seeded] = await usersWith("tester@example.test");

		await auth.api.signInMagicLink({
			body: { email: "tester@example.test", callbackURL: "/" },
			headers: new Headers(),
		});
		const link = latestLinkFor("tester@example.test", sent);
		if (!link) throw new Error("No link sent");
		const response = await auth.handler(new Request(link.url));
		const cookie = response.headers
			.getSetCookie()
			.map((c) => c.split(";")[0])
			.join("; ");

		const signedIn = await getSessionUser(auth, new Headers({ cookie }));
		expect(signedIn?.id).toBe(seeded?.id);
		expect(await usersWith("tester@example.test")).toHaveLength(1);
	});
});
