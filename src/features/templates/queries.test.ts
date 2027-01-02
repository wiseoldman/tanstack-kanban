// @vitest-environment node

import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { type Db, openMemoryDb } from "#/db";
import { user } from "#/features/auth/schema";
import type { Holder } from "#/features/board/holder";
import { LIMITS, limitError } from "#/features/board/limits";
import {
	addColumn,
	createBoard,
	deleteColumn,
	listBoards,
	listColumns,
	moveColumn,
	renameColumn,
} from "#/features/board/queries";
import { boardColumn } from "#/features/board/schema";
import {
	addCard,
	listCards,
	moveCard,
	updateCard,
} from "#/features/cards/queries";
import {
	addCardLabel,
	createLabel,
	listCardLabels,
	listLabels,
	updateLabel,
} from "#/features/labels/queries";
import { label } from "#/features/labels/schema";
import {
	createWorkspace,
	defaultWorkspace,
} from "#/features/workspaces/queries";

import type { TemplateContents } from "./builtin";
import {
	copyContents,
	copyTemplate,
	createBoardFromTemplate,
	createTemplate,
	deleteTemplate,
	findTemplate,
	listTemplates,
	makeTemplate,
	readContents,
	renameTemplate,
} from "./queries";
import { template } from "./schema";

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
		const columns = await listColumns(db, ada, { boardId: created.id });
		expect(columns.map((column) => column.name)).toEqual([
			"To do",
			"In progress",
			"Done",
		]);
		expect(await listLabels(db, ada, { boardId: created.id })).toEqual([]);
		expect(await listCards(db, ada, { boardId: created.id })).toEqual([]);
	});

	it("copies Software Development's Columns and Labels", async () => {
		const created = await fromTemplate("App", "software-development");

		expect(created).toMatchObject({ name: "App", ownerId: ada });
		expect(await listCards(db, ada, { boardId: created.id })).toEqual([]);

		const columns = await listColumns(db, ada, { boardId: created.id });
		expect(columns.map((column) => column.name)).toEqual([
			"Backlog",
			"To Do",
			"In Progress",
			"Code Review",
			"Done",
		]);
		const labels = await listLabels(db, ada, { boardId: created.id });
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
			listLabels(db, ada, { boardId: first.id }),
			listLabels(db, ada, { boardId: second.id }),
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
		const columns = await listColumns(db, ada, { boardId: created.id });
		const cards = await listCards(db, ada, { boardId: created.id });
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

		const labels = await listLabels(db, ada, { boardId: created.id });
		const nameOf = (labelId: string) =>
			labels.find((l) => l.id === labelId)?.name;
		const titleOf = (cardId: string) =>
			cards.find((c) => c.id === cardId)?.title;
		const links = await listCardLabels(db, ada, { boardId: created.id });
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
		expect(await listCards(db, bob, { boardId: created.id })).toEqual([]);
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

	it("gives the Board a key and numbers its Cards 1, 2, 3 in order", async () => {
		const created = await copyContents(
			db,
			ada,
			{ name: "Mobile app launch" },
			contents,
		);

		expect(created.key).toBe("MAL");
		const identifiers = async () =>
			(await listCards(db, ada, { boardId: created.id })).map(
				(c) => `${c.title} ${c.identifier}`,
			);
		expect(await identifiers()).toEqual([
			"Fix login MAL-1",
			"New menu MAL-2",
			"Ship it MAL-3",
		]);

		const [doing] = await listColumns(db, ada, { boardId: created.id });
		if (!doing) throw new Error("no Column");
		await addCard(db, ada, doing.id, { title: "Next" });
		expect(await identifiers()).toContain("Next MAL-4");
	});

	it("gives each copy with the same name its own key", async () => {
		const first = await copyContents(db, ada, { name: "Garden" }, contents);
		const second = await copyContents(db, ada, { name: "Garden" }, contents);

		expect([first.key, second.key]).toEqual(["GAR", "GAR2"]);
	});

	it("takes a name by the New dialog's rules", async () => {
		await expect(
			copyContents(db, ada, { name: "   " }, contents),
		).rejects.toThrow("needs a name");
	});
});

describe("A User's own Templates", () => {
	let db: Db;
	let ada: string;
	let bob: string;

	beforeEach(async () => {
		db = await openMemoryDb();
		ada = await addUser(db, "ada");
		bob = await addUser(db, "bob");
	});

	it("start empty, named and owned by the User, and list newest first", async () => {
		const first = await createTemplate(db, ada, { name: "  Sprint  " });
		const second = await createTemplate(db, ada, { name: "Sprint" });

		expect(first).toMatchObject({ name: "Sprint", ownerId: ada });
		expect((await listTemplates(db, ada)).map((t) => t.id)).toEqual([
			second.id,
			first.id,
		]);
		expect(await listColumns(db, ada, { templateId: first.id })).toEqual([]);
		expect(await listLabels(db, ada, { templateId: first.id })).toEqual([]);
	});

	it("list with how many Columns and Labels each holds", async () => {
		const created = await createTemplate(db, ada, { name: "Sprint" });
		const holder = { templateId: created.id };
		await addColumn(db, ada, holder, { name: "A" });
		await addColumn(db, ada, holder, { name: "B" });
		await createLabel(db, ada, holder, { name: "Bug", color: "red" });

		expect(await listTemplates(db, ada)).toMatchObject([
			{ id: created.id, columnCount: 2, labelCount: 1 },
		]);
	});

	it("take a name by the New dialog's rules", async () => {
		await expect(createTemplate(db, ada, { name: "  " })).rejects.toThrow(
			"needs a name",
		);
	});

	it("rename and delete", async () => {
		const created = await createTemplate(db, ada, { name: "Sprint" });

		expect(
			await renameTemplate(db, ada, created.id, { name: " Weekly " }),
		).toMatchObject({ id: created.id, name: "Weekly" });
		expect(await findTemplate(db, ada, created.id)).toMatchObject({
			name: "Weekly",
		});

		expect(await deleteTemplate(db, ada, created.id)).toBe(true);
		expect(await findTemplate(db, ada, created.id)).toBeUndefined();
		expect(await listTemplates(db, ada)).toEqual([]);
		expect(await deleteTemplate(db, ada, created.id)).toBe(false);
	});

	it("are the User's alone: another User's behaves like a missing one", async () => {
		const created = await createTemplate(db, ada, { name: "Sprint" });
		const holder = { templateId: created.id };

		expect(await listTemplates(db, bob)).toEqual([]);
		expect(await findTemplate(db, bob, created.id)).toBeUndefined();
		expect(
			await renameTemplate(db, bob, created.id, { name: "Mine" }),
		).toBeUndefined();
		expect(await deleteTemplate(db, bob, created.id)).toBe(false);
		expect(await addColumn(db, bob, holder, { name: "A" })).toBeUndefined();
		expect(
			await createLabel(db, bob, holder, { name: "Bug", color: "red" }),
		).toBeUndefined();

		const column = await addColumn(db, ada, holder, { name: "A" });
		if (!column) throw new Error("No Column");
		expect(await listColumns(db, bob, holder)).toEqual([]);
		expect(
			await addCard(db, bob, column.id, { title: "Card" }),
		).toBeUndefined();
		expect(await renameColumn(db, bob, column.id, { name: "B" })).toBe(
			undefined,
		);
		expect(await deleteColumn(db, bob, column.id)).toBe(false);
		expect(await findTemplate(db, ada, created.id)).toMatchObject({
			name: "Sprint",
		});
	});

	it("hold Columns, Cards and Labels that edit the way a Board's do", async () => {
		const created = await createTemplate(db, ada, { name: "Sprint" });
		const holder = { templateId: created.id };
		const todo = await addColumn(db, ada, holder, { name: "To do" });
		const done = await addColumn(db, ada, holder, { name: "Done" });
		const bug = await createLabel(db, ada, holder, {
			name: "Bug",
			color: "red",
		});
		if (!todo || !done || !bug) throw new Error("Missing a row");
		const card = await addCard(db, ada, todo.id, {
			title: "Triage",
			labelIds: [bug.id],
		});
		if (!card) throw new Error("No Card");

		expect(await moveColumn(db, ada, done.id, 0)).toBeDefined();
		expect(await moveCard(db, ada, card.id, done.id, 0)).toMatchObject({
			columnId: done.id,
		});
		expect(
			(await listColumns(db, ada, holder)).map((column) => column.name),
		).toEqual(["Done", "To do"]);
		expect(await listCards(db, ada, holder)).toMatchObject([
			{ title: "Triage", columnId: done.id },
		]);
		expect(await listCardLabels(db, ada, holder)).toEqual([
			{ cardId: card.id, labelId: bug.id },
		]);
		await expect(
			createLabel(db, ada, holder, { name: "bug", color: "blue" }),
		).rejects.toThrow("This template already has a label named");
	});

	it("keep their Columns and Labels apart from Boards'", async () => {
		const created = await createTemplate(db, ada, { name: "Sprint" });
		const holder = { templateId: created.id };
		const board = await createBoard(db, ada, { name: "Work" });
		const templateColumn = await addColumn(db, ada, holder, { name: "A" });
		const boardColumn = await addColumn(
			db,
			ada,
			{ boardId: board.id },
			{ name: "A" },
		);
		const boardLabel = await createLabel(
			db,
			ada,
			{ boardId: board.id },
			{ name: "Bug", color: "red" },
		);
		if (!templateColumn || !boardColumn || !boardLabel) {
			throw new Error("Missing a row");
		}
		const card = await addCard(db, ada, templateColumn.id, { title: "C" });
		if (!card) throw new Error("No Card");

		expect(await addCardLabel(db, ada, card.id, boardLabel.id)).toBe(false);
		expect(
			await addCard(db, ada, templateColumn.id, {
				title: "D",
				labelIds: [boardLabel.id],
			}),
		).toBeUndefined();
		expect(await moveCard(db, ada, card.id, boardColumn.id, 0)).toBe(undefined);
		expect(await listColumns(db, ada, { boardId: board.id })).toMatchObject([
			{ id: boardColumn.id },
		]);
	});

	it("keep no Card numbers when made from a Board, and give new ones on the next Board", async () => {
		const source = await copyContents(
			db,
			ada,
			{ name: "Source" },
			{
				labels: [],
				columns: [
					{ name: "Doing", cards: [{ title: "A" }, { title: "B" }] },
					{ name: "Done", cards: [{ title: "C" }] },
				],
			},
		);

		const made = await makeTemplate(db, ada, source.id, { name: "Sprint" });
		if (!made) throw new Error("no Template");

		const holder = { templateId: made.id };
		expect(
			(await listCards(db, ada, holder)).map((c) => [c.number, c.identifier]),
		).toEqual([
			[null, null],
			[null, null],
			[null, null],
		]);
		const board = await createBoardFromTemplate(db, ada, {
			name: "Sprint one",
			templateId: made.id,
		});
		if (!board) throw new Error("no Board");
		expect(
			(await listCards(db, ada, { boardId: board.id })).map(
				(c) => c.identifier,
			),
		).toEqual(["SO-1", "SO-2", "SO-3"]);
	});

	it("treat an id that isn't a UUID as missing", async () => {
		expect(await findTemplate(db, ada, "basic")).toBeUndefined();
		expect(await deleteTemplate(db, ada, "basic")).toBe(false);
	});
});

describe("Make template, and using an own Template", () => {
	let db: Db;
	let ada: string;
	let bob: string;

	beforeEach(async () => {
		db = await openMemoryDb();
		ada = await addUser(db, "ada");
		bob = await addUser(db, "bob");
	});

	/** A Board or Template's contents by name, to compare two of them. */
	async function snapshot(holder: Holder) {
		const [columns, cards, labels, links] = await Promise.all([
			listColumns(db, ada, holder),
			listCards(db, ada, holder),
			listLabels(db, ada, holder),
			listCardLabels(db, ada, holder),
		]);
		const labelName = (id: string) => labels.find((l) => l.id === id)?.name;
		return {
			labels: labels.map(({ name, color }) => ({ name, color })),
			columns: columns.map((column) => ({
				name: column.name,
				cards: cards
					.filter((c) => c.columnId === column.id)
					.map((c) => ({
						title: c.title,
						description: c.description,
						labels: links
							.filter((link) => link.cardId === c.id)
							.map((link) => labelName(link.labelId)),
					})),
			})),
		};
	}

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
					{ title: "New menu", labelIds: ["bug", "ux"] },
				],
			},
			{ name: "Done", cards: [{ title: "Ship it" }] },
			{ name: "Empty", cards: [] },
		],
	};

	async function made(boardId: string, name: string) {
		const created = await makeTemplate(db, ada, boardId, { name });
		if (!created) throw new Error("No Template");
		return created;
	}

	it("copies a Board's Columns, Cards, Labels and Card–Label links into a new Template", async () => {
		const board = await copyContents(db, ada, { name: "Work" }, contents);

		const created = await made(board.id, "  Work template  ");

		expect(created).toMatchObject({ name: "Work template", ownerId: ada });
		expect((await listTemplates(db, ada)).map((t) => t.id)).toEqual([
			created.id,
		]);
		const copied = await snapshot({ templateId: created.id });
		expect(copied).toEqual(await snapshot({ boardId: board.id }));
		expect(copied).toEqual({
			labels: [
				{ name: "Bug", color: "red" },
				{ name: "UX", color: "purple" },
			],
			columns: [
				{
					name: "Doing",
					cards: [
						{ title: "Fix login", description: "It loops", labels: ["Bug"] },
						{ title: "New menu", description: "", labels: ["Bug", "UX"] },
					],
				},
				{
					name: "Done",
					cards: [{ title: "Ship it", description: "", labels: [] }],
				},
				{ name: "Empty", cards: [] },
			],
		});
		const boardLabels = await listLabels(db, ada, { boardId: board.id });
		const templateLabels = await listLabels(db, ada, {
			templateId: created.id,
		});
		expect(
			templateLabels.some((l) => boardLabels.some((b) => b.id === l.id)),
		).toBe(false);
	});

	it("makes nothing from another User's Board, or with a blank name", async () => {
		const board = await copyContents(db, ada, { name: "Work" }, contents);

		expect(
			await makeTemplate(db, bob, board.id, { name: "Mine" }),
		).toBeUndefined();
		expect(await listTemplates(db, bob)).toEqual([]);
		await expect(
			makeTemplate(db, ada, board.id, { name: " " }),
		).rejects.toThrow("needs a name");
		expect(await listTemplates(db, ada)).toEqual([]);
	});

	it("uses an own Template for a new Board", async () => {
		const board = await copyContents(db, ada, { name: "Work" }, contents);
		const template = await made(board.id, "Work template");

		const fromTemplate = await createBoardFromTemplate(db, ada, {
			name: "Next",
			templateId: template.id,
		});

		expect(fromTemplate).toMatchObject({ name: "Next", ownerId: ada });
		if (!fromTemplate) throw new Error("No Board");
		expect(await snapshot({ boardId: fromTemplate.id })).toEqual(
			await snapshot({ templateId: template.id }),
		);
	});

	it("leaves due dates out of the Template and of the Boards made from it", async () => {
		const source = await copyContents(db, ada, { name: "Work" }, contents);
		const [first] = await listCards(db, ada, { boardId: source.id });
		if (!first) throw new Error("No Card");
		const dueOn = "2026-12-24";
		await updateCard(db, ada, first.id, { dueOn });

		const template = await made(source.id, "Work template");
		const board = await createBoardFromTemplate(db, ada, {
			name: "Next",
			templateId: template.id,
		});
		if (!board) throw new Error("No Board");

		const dueDates = async (holder: Holder) =>
			(await listCards(db, ada, holder)).map((c) => c.dueOn);
		expect(await dueDates({ boardId: source.id })).toEqual([dueOn, null, null]);
		expect(await dueDates({ templateId: template.id })).toEqual([
			null,
			null,
			null,
		]);
		expect(await dueDates({ boardId: board.id })).toEqual([null, null, null]);
	});

	it("won't use another User's Template", async () => {
		const template = await createTemplate(db, ada, { name: "Sprint" });

		expect(
			await createBoardFromTemplate(db, bob, {
				name: "Mine",
				templateId: template.id,
			}),
		).toBeUndefined();
		expect(await listBoards(db, bob)).toEqual([]);
	});

	it("keeps a Template and the Boards made from it apart once copied", async () => {
		const source = await copyContents(db, ada, { name: "Work" }, contents);
		const template = await made(source.id, "Work template");
		const board = await createBoardFromTemplate(db, ada, {
			name: "Next",
			templateId: template.id,
		});
		if (!board) throw new Error("No Board");
		const before = await snapshot({ boardId: board.id });
		const holder = { templateId: template.id };

		const [templateColumn] = await listColumns(db, ada, holder);
		const [templateCard] = await listCards(db, ada, holder);
		const [templateLabel] = await listLabels(db, ada, holder);
		if (!templateColumn || !templateCard || !templateLabel) {
			throw new Error("Missing a row");
		}
		await renameColumn(db, ada, templateColumn.id, { name: "Renamed" });
		await addCard(db, ada, templateColumn.id, { title: "New" });
		await updateCard(db, ada, templateCard.id, { title: "Changed" });
		await updateLabel(db, ada, templateLabel.id, { color: "green" });
		await addColumn(db, ada, holder, { name: "Extra" });
		await renameTemplate(db, ada, template.id, { name: "Renamed" });

		expect(await snapshot({ boardId: board.id })).toEqual(before);
		expect(await snapshot({ boardId: source.id })).toEqual(before);

		expect(await deleteTemplate(db, ada, template.id)).toBe(true);
		expect(await snapshot({ boardId: board.id })).toEqual(before);
		expect((await listBoards(db, ada)).map((b) => b.id).sort()).toEqual(
			[board.id, source.id].sort(),
		);
	});

	it("deletes a Template's Columns, Cards and Labels with it", async () => {
		const board = await copyContents(db, ada, { name: "Work" }, contents);
		const template = await made(board.id, "Work template");

		await deleteTemplate(db, ada, template.id);

		const left = await db
			.select({ id: boardColumn.id })
			.from(boardColumn)
			.where(eq(boardColumn.templateId, template.id));
		const leftLabels = await db
			.select({ id: label.id })
			.from(label)
			.where(eq(label.templateId, template.id));
		expect(left).toEqual([]);
		expect(leftLabels).toEqual([]);
		expect(await listCards(db, ada, { boardId: board.id })).toHaveLength(3);
	});

	it("removes a User's Templates with the User", async () => {
		await createTemplate(db, ada, { name: "Sprint" });
		await createTemplate(db, bob, { name: "Bob's" });

		await db.delete(user).where(eq(user.id, ada));

		const left = await db.select({ ownerId: template.ownerId }).from(template);
		expect(left).toEqual([{ ownerId: bob }]);
	});
});

describe("Columns and Labels belong to exactly one Board or Template", () => {
	let db: Db;
	let boardId: string;
	let templateId: string;

	beforeEach(async () => {
		db = await openMemoryDb();
		const ada = await addUser(db, "ada");
		boardId = (await createBoard(db, ada, { name: "Work" })).id;
		templateId = (await createTemplate(db, ada, { name: "Sprint" })).id;
	});

	it("refuses a Column on both, or on neither", async () => {
		await expect(
			db
				.insert(boardColumn)
				.values({ boardId, templateId, name: "A", position: "a0" }),
		).rejects.toThrow();
		await expect(
			db.insert(boardColumn).values({ name: "A", position: "a0" }),
		).rejects.toThrow();
	});

	it("refuses a Label on both, or on neither", async () => {
		await expect(
			db
				.insert(label)
				.values({ boardId, templateId, name: "Bug", color: "red" }),
		).rejects.toThrow();
		await expect(
			db.insert(label).values({ name: "Bug", color: "red" }),
		).rejects.toThrow();
	});
});

describe("Copying a Template to another Workspace", () => {
	let db: Db;
	let ada: string;
	let personal: string;
	let work: string;

	beforeEach(async () => {
		db = await openMemoryDb();
		ada = await addUser(db, "ada");
		personal = (await defaultWorkspace(db, ada)).id;
		work = (await createWorkspace(db, ada, { name: "Work" })).id;
	});

	/** A Template in Personal with two Columns, two Labels and three Cards. */
	async function sprint() {
		const board = await copyContents(
			db,
			ada,
			{ name: "Source" },
			{
				labels: [
					{ id: "bug", name: "Bug", color: "red" },
					{ id: "chore", name: "Chore", color: "blue" },
				],
				columns: [
					{
						name: "To do",
						cards: [
							{ title: "Plan", description: "**Why**", labelIds: ["bug"] },
							{ title: "Ship", labelIds: ["bug", "chore"] },
						],
					},
					{ name: "Done", cards: [{ title: "Start" }] },
				],
			},
		);
		const made = await makeTemplate(db, ada, board.id, { name: "Sprint" });
		if (!made) throw new Error("No Board to make a Template from");
		return made;
	}

	/** What a Template holds, without the Label ids, which differ per copy. */
	async function held(templateId: string) {
		const contents = await readContents(db, ada, { templateId });
		if (!contents) throw new Error("No such Template");
		const names = new Map(contents.labels.map((l) => [l.id, l.name]));
		return {
			labels: contents.labels.map(({ name, color }) => ({ name, color })),
			columns: contents.columns.map((column) => ({
				name: column.name,
				cards: column.cards.map(({ title, description, labelIds }) => ({
					title,
					description,
					labels: (labelIds ?? []).map((id) => names.get(id)).sort(),
				})),
			})),
		};
	}

	const namesIn = async (workspaceId: string) =>
		(await listTemplates(db, ada, { workspaceId })).map((t) => t.name);

	it("puts a Template with the same name and contents in that Workspace", async () => {
		const original = await sprint();

		const copy = await copyTemplate(db, ada, original.id, {
			workspaceId: work,
		});

		expect(copy).toMatchObject({ name: "Sprint", workspaceId: work });
		expect(copy?.id).not.toBe(original.id);
		expect(await held(copy?.id ?? "")).toEqual(await held(original.id));
		expect(await namesIn(personal)).toEqual(["Sprint"]);
		expect(await namesIn(work)).toEqual(["Sprint"]);
	});

	it("leaves the two independent", async () => {
		const original = await sprint();
		const copy = await copyTemplate(db, ada, original.id, {
			workspaceId: work,
		});
		const holder = { templateId: copy?.id ?? "" };
		const before = await held(original.id);

		const [column] = await listColumns(db, ada, holder);
		await deleteColumn(db, ada, column?.id ?? "");
		await renameTemplate(db, ada, holder.templateId, { name: "Other" });

		expect(await held(original.id)).toEqual(before);
		expect(await namesIn(personal)).toEqual(["Sprint"]);
	});

	it("is undefined for a missing Template and another User's", async () => {
		const original = await sprint();
		const eve = await addUser(db, "eve");
		const theirs = (await defaultWorkspace(db, eve)).id;

		for (const templateId of [crypto.randomUUID(), "not-an-id", "basic"]) {
			expect(
				await copyTemplate(db, ada, templateId, { workspaceId: work }),
			).toBeUndefined();
		}
		expect(
			await copyTemplate(db, eve, original.id, { workspaceId: theirs }),
		).toBeUndefined();
	});

	it("treats another User's Workspace like a missing one", async () => {
		const original = await sprint();
		const eve = await addUser(db, "eve");
		const theirs = (await defaultWorkspace(db, eve)).id;

		for (const workspaceId of [theirs, crypto.randomUUID(), "not-an-id"]) {
			await expect(
				copyTemplate(db, ada, original.id, { workspaceId }),
			).rejects.toThrow("Not found");
		}
		expect(await listTemplates(db, eve)).toEqual([]);
		expect(await listTemplates(db, ada)).toHaveLength(1);
	});

	it("saves nothing at the limit on Templates, and says which", async () => {
		const original = await sprint();
		for (let n = 1; n < LIMITS.templates; n++) {
			await createTemplate(db, ada, { name: `T${n}` });
		}

		await expect(
			copyTemplate(db, ada, original.id, { workspaceId: work }),
		).rejects.toThrow(limitError("templates").message);

		expect(await namesIn(work)).toEqual([]);
	});
});
