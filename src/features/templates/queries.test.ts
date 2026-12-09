// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";

import { type Db, openMemoryDb } from "#/db";
import { user } from "#/features/auth/schema";
import { listBoards, listColumns } from "#/features/board/queries";
import { listCards } from "#/features/cards/queries";
import { listCardLabels, listLabels } from "#/features/labels/queries";

import type { TemplateContents } from "./builtin";
import { copyContents, createBoardFromTemplate } from "./queries";

async function addUser(db: Db, id: string): Promise<string> {
	await db.insert(user).values({ id, name: id, email: `${id}@example.test` });
	return id;
}

describe("Creating a Board from a Template", () => {
	let db: Db;
	let ada: string;

	beforeEach(async () => {
		db = await openMemoryDb();
		ada = await addUser(db, "ada");
	});

	/** A Board made from the built-in Template; throws when there is none. */
	async function fromTemplate(name: string, templateId: string) {
		const created = await createBoardFromTemplate(db, ada, {
			name,
			templateId,
		});
		if (!created) throw new Error(`No built-in Template ${templateId}`);
		return created;
	}

	it("copies Basic's Columns, and no Labels, into a new Board the User owns", async () => {
		const created = await fromTemplate("  Chores  ", "basic");

		expect(created).toMatchObject({ name: "Chores", ownerId: ada });
		expect(await listBoards(db, ada)).toEqual([created]);
		const columns = await listColumns(db, ada, created.id);
		expect(columns.map((column) => column.name)).toEqual([
			"To do",
			"In progress",
			"Done",
		]);
		expect(await listLabels(db, ada, created.id)).toEqual([]);
		expect(await listCards(db, ada, created.id)).toEqual([]);
	});

	it("copies Software Development's Columns and Labels", async () => {
		const created = await fromTemplate("App", "software-development");

		expect(created).toMatchObject({ name: "App", ownerId: ada });
		expect(await listCards(db, ada, created.id)).toEqual([]);

		const columns = await listColumns(db, ada, created.id);
		expect(columns.map((column) => column.name)).toEqual([
			"Backlog",
			"To Do",
			"In Progress",
			"Code Review",
			"Done",
		]);
		const labels = await listLabels(db, ada, created.id);
		expect(labels.map(({ name, color }) => ({ name, color }))).toEqual([
			{ name: "Bug", color: "red" },
			{ name: "Chore", color: "teal" },
			{ name: "Feature", color: "blue" },
		]);
	});

	it("makes nothing for a Template that isn't built in", async () => {
		expect(
			await createBoardFromTemplate(db, ada, { name: "X", templateId: "nope" }),
		).toBeUndefined();
		expect(await listBoards(db, ada)).toEqual([]);
	});

	it("gives each Board made from a Template its own Columns and Labels", async () => {
		const first = await fromTemplate("One", "software-development");
		const second = await fromTemplate("Two", "software-development");

		const [firstLabels, secondLabels] = await Promise.all([
			listLabels(db, ada, first.id),
			listLabels(db, ada, second.id),
		]);
		const ids = [...firstLabels, ...secondLabels].map((l) => l.id);
		expect(new Set(ids).size).toBe(6);
		expect(secondLabels.every((l) => l.boardId === second.id)).toBe(true);
	});
});

describe("Copying contents into a new Board", () => {
	let db: Db;
	let ada: string;
	let bob: string;

	beforeEach(async () => {
		db = await openMemoryDb();
		ada = await addUser(db, "ada");
		bob = await addUser(db, "bob");
	});

	const contents: TemplateContents = {
		labels: [
			{ id: "bug", name: "Bug", color: "red" },
			{ id: "ux", name: "UX", color: "purple" },
		],
		columns: [
			{
				name: "Doing",
				cards: [
					{ title: "Fix login", description: "It loops", labelIds: ["bug"] },
					{ title: "New menu", labelIds: ["ux", "bug"] },
				],
			},
			{ name: "Done", cards: [{ title: "Ship it" }] },
		],
	};

	it("copies Cards in order, with the Labels they carry", async () => {
		const created = await copyContents(db, ada, { name: "Copy" }, contents);

		expect(created).toMatchObject({ name: "Copy", ownerId: ada });
		const columns = await listColumns(db, ada, created.id);
		const cards = await listCards(db, ada, created.id);
		expect(
			cards.map((c) => ({
				column: columns.find((column) => column.id === c.columnId)?.name,
				title: c.title,
				description: c.description,
			})),
		).toEqual([
			{ column: "Doing", title: "Fix login", description: "It loops" },
			{ column: "Doing", title: "New menu", description: "" },
			{ column: "Done", title: "Ship it", description: "" },
		]);

		const labels = await listLabels(db, ada, created.id);
		const nameOf = (labelId: string) =>
			labels.find((l) => l.id === labelId)?.name;
		const titleOf = (cardId: string) =>
			cards.find((c) => c.id === cardId)?.title;
		const links = await listCardLabels(db, ada, created.id);
		expect(
			links.map((link) => [titleOf(link.cardId), nameOf(link.labelId)]).sort(),
		).toEqual([
			["Fix login", "Bug"],
			["New menu", "Bug"],
			["New menu", "UX"],
		]);
	});

	it("is the User's alone", async () => {
		const created = await copyContents(db, ada, { name: "Copy" }, contents);

		expect(await listBoards(db, bob)).toEqual([]);
		expect(await listCards(db, bob, created.id)).toEqual([]);
	});

	it("writes nothing when part of the copy fails", async () => {
		const broken: TemplateContents = {
			labels: [
				{ id: "a", name: "Same", color: "red" },
				{ id: "b", name: "same", color: "blue" },
			],
			columns: [{ name: "Doing", cards: [{ title: "Card" }] }],
		};

		await expect(
			copyContents(db, ada, { name: "Copy" }, broken),
		).rejects.toThrow();
		expect(await listBoards(db, ada)).toEqual([]);
	});

	it("refuses a Card carrying a Label that isn't in the contents", async () => {
		await expect(
			copyContents(
				db,
				ada,
				{ name: "Copy" },
				{
					labels: [],
					columns: [{ name: "A", cards: [{ title: "C", labelIds: ["x"] }] }],
				},
			),
		).rejects.toThrow("missing Label");
		expect(await listBoards(db, ada)).toEqual([]);
	});

	it("takes a name by the New dialog's rules", async () => {
		await expect(
			copyContents(db, ada, { name: "   " }, contents),
		).rejects.toThrow("needs a name");
	});
});
