// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";

import { type Db, openMemoryDb } from "#/db";
import { user } from "#/features/auth/schema";
import { addColumn, createBoard, deleteBoard } from "#/features/board/queries";
import { addCard } from "#/features/cards/queries";

import {
	addCardLabel,
	createLabel,
	deleteLabel,
	listCardLabels,
	listLabels,
	removeCardLabel,
	updateLabel,
} from "./queries";
import { cardLabel as cardLabelTable, label as labelTable } from "./schema";

async function addUser(db: Db, id: string): Promise<string> {
	await db.insert(user).values({ id, name: id, email: `${id}@example.test` });
	return id;
}

describe("Label queries", () => {
	let db: Db;
	let ada: string;
	let bob: string;
	let garden: string;

	/** The Board's Labels as "name (colour)", in order. */
	const shown = async (boardId = garden, ownerId = ada) =>
		(await listLabels(db, ownerId, { boardId: boardId })).map(
			(l) => `${l.name} (${l.color})`,
		);

	beforeEach(async () => {
		db = await openMemoryDb();
		ada = await addUser(db, "ada");
		bob = await addUser(db, "bob");
		garden = (await createBoard(db, ada, { name: "Garden" })).id;
	});

	describe("createLabel", () => {
		it("adds a trimmed Label to the Board, listed by name", async () => {
			await createLabel(
				db,
				ada,
				{ boardId: garden },
				{ name: " Weeds ", color: "green" },
			);
			await createLabel(
				db,
				ada,
				{ boardId: garden },
				{ name: "bugs", color: "red" },
			);

			expect(await shown()).toEqual(["bugs (red)", "Weeds (green)"]);
		});

		it("rejects blank names, long names, unknown colours and repeated names", async () => {
			await createLabel(
				db,
				ada,
				{ boardId: garden },
				{ name: "Weeds", color: "green" },
			);

			await expect(
				createLabel(
					db,
					ada,
					{ boardId: garden },
					{ name: "  ", color: "green" },
				),
			).rejects.toThrow("needs a name");
			await expect(
				createLabel(
					db,
					ada,
					{ boardId: garden },
					{ name: "x".repeat(41), color: "green" },
				),
			).rejects.toThrow("at most 40");
			await expect(
				createLabel(
					db,
					ada,
					{ boardId: garden },
					{
						name: "Rain",
						color: "brown" as "green",
					},
				),
			).rejects.toThrow("isn't a Label colour");
			await expect(
				createLabel(
					db,
					ada,
					{ boardId: garden },
					{ name: "WEEDS", color: "red" },
				),
			).rejects.toThrow("already has a label");
			expect(await shown()).toEqual(["Weeds (green)"]);
		});

		it("lets two Boards use the same name", async () => {
			const kitchen = (await createBoard(db, ada, { name: "Kitchen" })).id;
			await createLabel(
				db,
				ada,
				{ boardId: garden },
				{ name: "Urgent", color: "red" },
			);
			await createLabel(
				db,
				ada,
				{ boardId: kitchen },
				{ name: "Urgent", color: "orange" },
			);

			expect(await shown(kitchen)).toEqual(["Urgent (orange)"]);
		});

		it("does nothing on another User's Board", async () => {
			expect(
				await createLabel(
					db,
					bob,
					{ boardId: garden },
					{ name: "Mine", color: "blue" },
				),
			).toBeUndefined();
			expect(await shown()).toEqual([]);
			expect(await shown(garden, bob)).toEqual([]);
		});
	});

	describe("updateLabel", () => {
		it("renames and recolours a Label", async () => {
			const weeds = await label("Weeds", "green");

			await updateLabel(db, ada, weeds, { name: " Pests " });
			await updateLabel(db, ada, weeds, { color: "purple" });

			expect(await shown()).toEqual(["Pests (purple)"]);
		});

		it("may change only a name's case, but not take another Label's name", async () => {
			const weeds = await label("Weeds", "green");
			await label("Bugs", "red");

			await updateLabel(db, ada, weeds, { name: "weeds" });
			await expect(
				updateLabel(db, ada, weeds, { name: "bugs" }),
			).rejects.toThrow("already has a label");
			expect(await shown()).toEqual(["Bugs (red)", "weeds (green)"]);
		});

		it("leaves another User's Label alone", async () => {
			const weeds = await label("Weeds", "green");

			expect(
				await updateLabel(db, bob, weeds, { name: "Bob's", color: "red" }),
			).toBeUndefined();
			expect(await updateLabel(db, ada, "not-a-uuid", { name: "x" })).toBe(
				undefined,
			);
			expect(await shown()).toEqual(["Weeds (green)"]);
		});
	});

	describe("Labels on Cards", () => {
		let todo: string;
		let sow: string;
		let water: string;

		beforeEach(async () => {
			todo =
				(await addColumn(db, ada, { boardId: garden }, { name: "To do" }))
					?.id ?? "";
			sow = (await addCard(db, ada, todo, { title: "Sow" }))?.id ?? "";
			water = (await addCard(db, ada, todo, { title: "Water" }))?.id ?? "";
		});

		/** Each Card's Label names, as "Card: names". */
		const carried = async (boardId = garden, ownerId = ada) => {
			const names = new Map(
				(await listLabels(db, ada, { boardId: garden })).map((l) => [
					l.id,
					l.name,
				]),
			);
			const titles = new Map([
				[sow, "Sow"],
				[water, "Water"],
			]);
			return (await listCardLabels(db, ownerId, { boardId: boardId }))
				.map((row) => `${titles.get(row.cardId)}: ${names.get(row.labelId)}`)
				.sort();
		};

		it("adds and removes any number of the Board's Labels", async () => {
			const weeds = await label("Weeds", "green");
			const urgent = await label("Urgent", "red");

			expect(await addCardLabel(db, ada, sow, weeds)).toBe(true);
			expect(await addCardLabel(db, ada, sow, urgent)).toBe(true);
			expect(await addCardLabel(db, ada, water, urgent)).toBe(true);
			// Adding one it already carries changes nothing.
			expect(await addCardLabel(db, ada, sow, weeds)).toBe(true);
			expect(await carried()).toEqual([
				"Sow: Urgent",
				"Sow: Weeds",
				"Water: Urgent",
			]);

			expect(await removeCardLabel(db, ada, sow, urgent)).toBe(true);
			expect(await carried()).toEqual(["Sow: Weeds", "Water: Urgent"]);
		});

		it("rejects a Label from another Board", async () => {
			const kitchen = (await createBoard(db, ada, { name: "Kitchen" })).id;
			const elsewhere = (
				await createLabel(
					db,
					ada,
					{ boardId: kitchen },
					{ name: "Dishes", color: "blue" },
				)
			)?.id;

			expect(await addCardLabel(db, ada, sow, elsewhere ?? "")).toBe(false);
			expect(await listCardLabels(db, ada, { boardId: garden })).toEqual([]);
			expect(await listCardLabels(db, ada, { boardId: kitchen })).toEqual([]);
		});

		it("doesn't let another User label, unlabel or read a Card", async () => {
			const weeds = await label("Weeds", "green");
			await addCardLabel(db, ada, sow, weeds);

			expect(await addCardLabel(db, bob, water, weeds)).toBe(false);
			expect(await removeCardLabel(db, bob, sow, weeds)).toBe(false);
			expect(await listCardLabels(db, bob, { boardId: garden })).toEqual([]);
			expect(await addCardLabel(db, ada, "nope", weeds)).toBe(false);
			expect(await carried()).toEqual(["Sow: Weeds"]);
		});

		it("deleting a Label removes it from every Card", async () => {
			const weeds = await label("Weeds", "green");
			const urgent = await label("Urgent", "red");
			await addCardLabel(db, ada, sow, weeds);
			await addCardLabel(db, ada, water, weeds);
			await addCardLabel(db, ada, water, urgent);

			expect(await deleteLabel(db, bob, weeds)).toBe(false);
			expect(await deleteLabel(db, ada, weeds)).toBe(true);

			expect(await shown()).toEqual(["Urgent (red)"]);
			expect(await carried()).toEqual(["Water: Urgent"]);
			expect(await deleteLabel(db, ada, weeds)).toBe(false);
		});

		it("deleting the Board deletes its Labels and where they were", async () => {
			const weeds = await label("Weeds", "green");
			await addCardLabel(db, ada, sow, weeds);

			await deleteBoard(db, ada, garden);

			expect(await db.select().from(labelTable)).toEqual([]);
			expect(await db.select().from(cardLabelTable)).toEqual([]);
		});
	});

	async function label(
		name: string,
		color: Parameters<typeof createLabel>[3]["color"],
	): Promise<string> {
		const created = await createLabel(
			db,
			ada,
			{ boardId: garden },
			{ name, color },
		);
		if (!created) throw new Error("no Label");
		return created.id;
	}
});
