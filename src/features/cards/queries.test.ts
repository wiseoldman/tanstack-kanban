// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";

import { type Db, openMemoryDb } from "#/db";
import { user } from "#/features/auth/schema";
import {
	addColumn,
	createBoard,
	deleteBoard,
	deleteColumn,
} from "#/features/board/queries";
import { createLabel, listCardLabels } from "#/features/labels/queries";
import { createTemplate } from "#/features/templates/queries";

import {
	addCard,
	deleteCard,
	findCard,
	listCards,
	moveCard,
	updateCard,
} from "./queries";
import { card as cardTable } from "./schema";

async function addUser(db: Db, id: string): Promise<string> {
	await db.insert(user).values({ id, name: id, email: `${id}@example.test` });
	return id;
}

describe("Card queries", () => {
	let db: Db;
	let ada: string;
	let bob: string;
	let garden: string;
	let todo: string;
	let done: string;

	/** The Board's Cards as "Column: title", in order. */
	const shown = async (boardId = garden, ownerId = ada) => {
		const names: Record<string, string> = { [todo]: "To do", [done]: "Done" };
		return (await listCards(db, ownerId, { boardId: boardId })).map(
			(c) => `${names[c.columnId] ?? "?"}: ${c.title}`,
		);
	};

	async function column(boardId: string, name: string): Promise<string> {
		const created = await addColumn(db, ada, { boardId: boardId }, { name });
		if (!created) throw new Error("no Column");
		return created.id;
	}

	async function card(columnId: string, title: string): Promise<string> {
		const created = await addCard(db, ada, columnId, { title });
		if (!created) throw new Error("no Card");
		return created.id;
	}

	beforeEach(async () => {
		db = await openMemoryDb();
		ada = await addUser(db, "ada");
		bob = await addUser(db, "bob");
		garden = (await createBoard(db, ada, { name: "Garden" })).id;
		todo = await column(garden, "To do");
		done = await column(garden, "Done");
	});

	it("a new Board has no Cards", async () => {
		expect(await listCards(db, ada, { boardId: garden })).toEqual([]);
	});

	it("adds Cards at the bottom of their Column, listed Column by Column", async () => {
		const first = await addCard(db, ada, todo, { title: "Dig beds" });
		await addCard(db, ada, done, { title: "Buy seeds" });
		await addCard(db, ada, todo, { title: "Sow peas" });

		expect(first).toMatchObject({
			title: "Dig beds",
			description: "",
			columnId: todo,
		});
		expect(await shown()).toEqual([
			"To do: Dig beds",
			"To do: Sow peas",
			"Done: Buy seeds",
		]);
	});

	it("trims a Card's title and refuses a blank or too long one", async () => {
		await addCard(db, ada, todo, { title: "  Dig beds " });

		await expect(addCard(db, ada, todo, { title: " " })).rejects.toThrow(
			"A Card needs a title",
		);
		await expect(
			addCard(db, ada, todo, { title: "x".repeat(201) }),
		).rejects.toThrow("A Card title is at most 200 characters");
		expect(await shown()).toEqual(["To do: Dig beds"]);
	});

	describe("adding with a description and Labels", () => {
		let weeds: string;
		let bugs: string;

		async function labelOn(boardId: string, ownerId: string, name: string) {
			const created = await createLabel(
				db,
				ownerId,
				{ boardId: boardId },
				{
					name,
					color: "green",
				},
			);
			if (!created) throw new Error("no Label");
			return created.id;
		}

		/** The Board's Cards' Labels, as "title: label id". */
		const tagged = async () => {
			const titles = new Map(
				(await listCards(db, ada, { boardId: garden })).map((c) => [
					c.id,
					c.title,
				]),
			);
			return (await listCardLabels(db, ada, { boardId: garden })).map(
				(row) => `${titles.get(row.cardId)}: ${row.labelId}`,
			);
		};

		beforeEach(async () => {
			weeds = await labelOn(garden, ada, "Weeds");
			bugs = await labelOn(garden, ada, "Bugs");
		});

		it("saves the description and the Labels with the Card", async () => {
			const created = await addCard(db, ada, done, {
				title: "Dig beds",
				description: "Front and back.",
				labelIds: [weeds, bugs, weeds],
			});

			expect(created).toMatchObject({
				title: "Dig beds",
				description: "Front and back.",
				columnId: done,
			});
			expect(await shown()).toEqual(["Done: Dig beds"]);
			expect((await tagged()).sort()).toEqual(
				[`Dig beds: ${weeds}`, `Dig beds: ${bugs}`].sort(),
			);
		});

		it("creates nothing when a Label isn't on the Column's Board", async () => {
			const shed = (await createBoard(db, ada, { name: "Shed" })).id;
			const tools = await labelOn(shed, ada, "Tools");
			const bobs = (await createBoard(db, bob, { name: "Bob's" })).id;
			const bobsLabel = await labelOn(bobs, bob, "Bob's");

			for (const other of [tools, bobsLabel, "not-a-uuid"]) {
				expect(
					await addCard(db, ada, todo, {
						title: "Dig beds",
						labelIds: [weeds, other],
					}),
				).toBeUndefined();
			}
			expect(await shown()).toEqual([]);
			expect(await tagged()).toEqual([]);
		});

		it("creates nothing in another User's Column, or with a too long description", async () => {
			expect(
				await addCard(db, bob, todo, { title: "Bob's", labelIds: [weeds] }),
			).toBeUndefined();
			await expect(
				addCard(db, ada, todo, {
					title: "Dig beds",
					description: "x".repeat(10_001),
					labelIds: [weeds],
				}),
			).rejects.toThrow("A Card description is at most 10000 characters");

			expect(await shown()).toEqual([]);
			expect(await tagged()).toEqual([]);
		});
	});

	it("edits a Card's title and description, apart or together", async () => {
		const dig = await card(todo, "Dig beds");

		const titled = await updateCard(db, ada, dig, { title: " Dig two beds " });
		expect(titled).toMatchObject({ title: "Dig two beds", description: "" });

		const described = await updateCard(db, ada, dig, {
			description: "Front and back.\nUse the fork.",
		});
		expect(described).toMatchObject({
			title: "Dig two beds",
			description: "Front and back.\nUse the fork.",
		});

		const both = await updateCard(db, ada, dig, {
			title: "Dig",
			description: "",
		});
		expect(both).toMatchObject({ title: "Dig", description: "" });
		expect(await shown()).toEqual(["To do: Dig"]);
	});

	it("edits with the title rules, and a description of at most 10,000 characters", async () => {
		const dig = await card(todo, "Dig beds");

		await expect(updateCard(db, ada, dig, { title: "  " })).rejects.toThrow(
			"A Card needs a title",
		);
		await expect(
			updateCard(db, ada, dig, { description: "x".repeat(10_001) }),
		).rejects.toThrow("A Card description is at most 10000 characters");
		const long = await updateCard(db, ada, dig, {
			description: "x".repeat(10_000),
		});
		expect(long?.description).toHaveLength(10_000);
		expect(await shown()).toEqual(["To do: Dig beds"]);
	});

	describe("numbers and identifiers", () => {
		/** The Board's Cards as "title identifier", in order. */
		const identified = async () =>
			(await listCards(db, ada, { boardId: garden })).map(
				(c) => `${c.title} ${c.identifier}`,
			);

		it("numbers a Board's Cards from 1 as they are added, across Columns", async () => {
			const first = await addCard(db, ada, todo, { title: "A" });
			await card(done, "B");
			await card(todo, "C");

			expect(first).toMatchObject({ number: 1, boardId: garden });
			expect(await identified()).toEqual(["A GAR-1", "C GAR-3", "B GAR-2"]);
		});

		it("never reuses a deleted Card's number", async () => {
			await card(todo, "A");
			const b = await card(todo, "B");
			await deleteCard(db, ada, b);

			await card(todo, "C");

			expect(await identified()).toEqual(["A GAR-1", "C GAR-3"]);
		});

		it("keeps a Card's number when it moves to another Column", async () => {
			const a = await card(todo, "A");

			await moveCard(db, ada, a, done, 0);

			expect(await identified()).toEqual(["A GAR-1"]);
		});

		it("gives Cards added at the same time different numbers", async () => {
			const added = await Promise.all(
				["A", "B", "C", "D"].map((title) => addCard(db, ada, todo, { title })),
			);

			expect(added.map((c) => c?.number).sort()).toEqual([1, 2, 3, 4]);
		});

		it("numbers each Board on its own", async () => {
			const home = (await createBoard(db, ada, { name: "Home" })).id;
			const homeTodo = await column(home, "To do");
			await card(todo, "A");

			const other = await addCard(db, ada, homeTodo, { title: "Paint" });

			expect(other?.number).toBe(1);
			expect(
				(await listCards(db, ada, { boardId: home })).map((c) => c.identifier),
			).toEqual(["HOM-1"]);
		});

		it("gives a Template's Cards no number or identifier", async () => {
			const template = await createTemplate(db, ada, { name: "Sprint" });
			const holder = { templateId: template.id };
			const sprintTodo = await addColumn(db, ada, holder, { name: "To do" });
			if (!sprintTodo) throw new Error("no Column");

			const added = await addCard(db, ada, sprintTodo.id, { title: "Plan" });

			expect(added).toMatchObject({ number: null, boardId: null });
			expect(await listCards(db, ada, holder)).toMatchObject([
				{ title: "Plan", identifier: null },
			]);
		});
	});

	it("deletes a Card and keeps the others in order", async () => {
		await card(todo, "A");
		const b = await card(todo, "B");
		await card(todo, "C");

		expect(await deleteCard(db, ada, b)).toBe(true);

		expect(await shown()).toEqual(["To do: A", "To do: C"]);
		expect(await deleteCard(db, ada, b)).toBe(false);
	});

	it("never adds to, lists or changes another User's Cards", async () => {
		const dig = await card(todo, "Dig beds");

		expect(await listCards(db, bob, { boardId: garden })).toEqual([]);
		expect(await findCard(db, bob, dig)).toBeUndefined();
		expect(await addCard(db, bob, todo, { title: "Bob's" })).toBeUndefined();
		expect(await updateCard(db, bob, dig, { title: "Bob's" })).toBeUndefined();
		expect(await moveCard(db, bob, dig, done, 0)).toBeUndefined();
		expect(await deleteCard(db, bob, dig)).toBe(false);

		expect(await shown()).toEqual(["To do: Dig beds"]);
		expect(await findCard(db, ada, dig)).toMatchObject({ title: "Dig beds" });
	});

	it("never moves a Card into another User's Column", async () => {
		const dig = await card(todo, "Dig beds");
		const bobs = (await createBoard(db, bob, { name: "Bob's" })).id;
		const bobsColumn = await addColumn(
			db,
			bob,
			{ boardId: bobs },
			{ name: "Bob's" },
		);
		if (!bobsColumn) throw new Error("no Column");

		expect(await moveCard(db, ada, dig, bobsColumn.id, 0)).toBeUndefined();
		expect(await listCards(db, bob, { boardId: bobs })).toEqual([]);
	});

	it("finds no Card, or Column, for ids that don't exist", async () => {
		const missing = "00000000-0000-4000-8000-00000000abcd";
		const dig = await card(todo, "Dig beds");

		expect(await listCards(db, ada, { boardId: "not-a-uuid" })).toEqual([]);
		expect(await findCard(db, ada, "not-a-uuid")).toBeUndefined();
		expect(await addCard(db, ada, missing, { title: "x" })).toBeUndefined();
		expect(
			await addCard(db, ada, "not-a-uuid", { title: "x" }),
		).toBeUndefined();
		expect(await updateCard(db, ada, missing, { title: "x" })).toBeUndefined();
		expect(await moveCard(db, ada, dig, missing, 0)).toBeUndefined();
		expect(await moveCard(db, ada, "not-a-uuid", todo, 0)).toBeUndefined();
		expect(await deleteCard(db, ada, "not-a-uuid")).toBe(false);
	});

	it("deletes a Column's Cards with it, and no others", async () => {
		await card(todo, "Dig beds");
		await card(done, "Buy seeds");

		expect(await deleteColumn(db, ada, todo)).toBe(true);

		// Read the table itself: with the Column gone, listCards would not show
		// its Cards whether or not they are left behind.
		const left = await db.select().from(cardTable);
		expect(left.map((c) => c.title)).toEqual(["Buy seeds"]);
	});

	it("deletes a Board's Cards with it, and no others", async () => {
		const shed = (await createBoard(db, ada, { name: "Shed" })).id;
		await card(await column(shed, "Tools"), "Oil the hinges");
		await card(todo, "Dig beds");

		expect(await deleteBoard(db, ada, garden)).toBe(true);

		const left = await db.select().from(cardTable);
		expect(left.map((c) => c.title)).toEqual(["Oil the hinges"]);
	});

	describe("moving", () => {
		const ids: Record<string, string> = {};

		beforeEach(async () => {
			for (const title of ["A", "B", "C", "D"])
				ids[title] = await card(todo, title);
			ids.X = await card(done, "X");
		});

		const move = (title: string, columnId: string, toIndex: number) =>
			moveCard(db, ada, ids[title] as string, columnId, toIndex);

		it("moves a Card to the top, the middle and the bottom of its Column", async () => {
			await move("C", todo, 0);
			expect(await shown()).toEqual([
				"To do: C",
				"To do: A",
				"To do: B",
				"To do: D",
				"Done: X",
			]);

			await move("D", todo, 1);
			await move("C", todo, 3);
			expect(await shown()).toEqual([
				"To do: D",
				"To do: A",
				"To do: B",
				"To do: C",
				"Done: X",
			]);
		});

		it("moves a Card into another Column, at the index given", async () => {
			const moved = await move("B", done, 0);
			await move("C", done, 99);

			expect(moved).toMatchObject({ id: ids.B, columnId: done });
			expect(await shown()).toEqual([
				"To do: A",
				"To do: D",
				"Done: B",
				"Done: X",
				"Done: C",
			]);
		});

		it("moves a Card into an empty Column", async () => {
			const empty = await column(garden, "Later");

			await move("A", empty, 0);

			const later = (await listCards(db, ada, { boardId: garden })).filter(
				(c) => c.columnId === empty,
			);
			expect(later.map((c) => c.title)).toEqual(["A"]);
		});

		it("clamps an index past either end", async () => {
			await move("A", todo, 99);
			await move("D", todo, -5);

			expect(await shown()).toEqual([
				"To do: D",
				"To do: B",
				"To do: C",
				"To do: A",
				"Done: X",
			]);
		});

		it("keeps the order through many moves between the same two Cards", async () => {
			for (let i = 0; i < 30; i++) await move(i % 2 ? "C" : "D", todo, 1);

			expect(await shown()).toEqual([
				"To do: A",
				"To do: C",
				"To do: D",
				"To do: B",
				"Done: X",
			]);
		});

		it("moves two Cards to the same place at the same time", async () => {
			await Promise.all([move("C", done, 0), move("D", done, 0)]);

			const titles = (await shown()).filter((t) => t.startsWith("Done"));
			expect(titles.slice(0, 2).sort()).toEqual(["Done: C", "Done: D"]);
			expect(titles.slice(2)).toEqual(["Done: X"]);
		});

		it("adds below the last Card, however the Cards were moved", async () => {
			await move("D", todo, 0);
			await card(todo, "E");

			expect((await shown()).slice(0, 5)).toEqual([
				"To do: D",
				"To do: A",
				"To do: B",
				"To do: C",
				"To do: E",
			]);
		});

		it("never moves a Card to a Column on another Board", async () => {
			const shed = (await createBoard(db, ada, { name: "Shed" })).id;
			const elsewhere = await column(shed, "Elsewhere");

			expect(await move("A", elsewhere, 0)).toBeUndefined();
			expect(await listCards(db, ada, { boardId: shed })).toEqual([]);
		});
	});

	describe("due dates", () => {
		const due = "2026-12-24";
		const later = "2027-01-02";

		/** The Board's Cards' due dates, in order. */
		const dueDates = async () =>
			(await listCards(db, ada, { boardId: garden })).map((c) => c.dueOn);

		it("a Card has none unless it is given one", async () => {
			await addCard(db, ada, todo, { title: "Dig beds" });
			await addCard(db, ada, todo, { title: "Sow peas", dueOn: due });

			expect(await dueDates()).toEqual([null, due]);
		});

		it("can be set, changed and cleared, and other edits leave it alone", async () => {
			const id = await card(todo, "Dig beds");

			expect(await updateCard(db, ada, id, { dueOn: due })).toMatchObject({
				title: "Dig beds",
				dueOn: due,
			});
			await updateCard(db, ada, id, { title: "Dig two beds" });
			expect(await dueDates()).toEqual([due]);
			await updateCard(db, ada, id, { dueOn: later });
			expect(await dueDates()).toEqual([later]);
			await updateCard(db, ada, id, { dueOn: null });
			expect(await dueDates()).toEqual([null]);
		});

		it("must be a real day", async () => {
			const id = await card(todo, "Dig beds");

			for (const invalid of [
				"tomorrow-ish",
				"2027-04-31",
				"2027-1-2",
				"0000-01-01",
				"",
			]) {
				await expect(
					updateCard(db, ada, id, { dueOn: invalid }),
				).rejects.toThrow("A due date must be a valid date");
				await expect(
					addCard(db, ada, todo, { title: "Sow peas", dueOn: invalid }),
				).rejects.toThrow("A due date must be a valid date");
			}
			expect(await dueDates()).toEqual([null]);
		});

		it("can't be set on another User's Card, which behaves like a missing one", async () => {
			const id = await card(todo, "Dig beds");

			expect(await updateCard(db, bob, id, { dueOn: due })).toBeUndefined();
			expect(
				await addCard(db, bob, todo, { title: "Mine", dueOn: due }),
			).toBeUndefined();
			expect(await dueDates()).toEqual([null]);
		});

		it("are refused on a Template's Cards", async () => {
			const template = await createTemplate(db, ada, { name: "Sprint" });
			const holder = { templateId: template.id };
			const column = await addColumn(db, ada, holder, { name: "To do" });
			if (!column) throw new Error("no Column");
			const id = await card(column.id, "Triage");

			await expect(updateCard(db, ada, id, { dueOn: due })).rejects.toThrow(
				"A Card on a Template can't have a due date",
			);
			await expect(
				addCard(db, ada, column.id, { title: "Plan", dueOn: due }),
			).rejects.toThrow("A Card on a Template can't have a due date");
			expect(await updateCard(db, bob, id, { dueOn: due })).toBeUndefined();
			expect(await listCards(db, ada, holder)).toMatchObject([
				{ title: "Triage", dueOn: null },
			]);
		});
	});
});
