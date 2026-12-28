// @vitest-environment node
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { type Db, openMemoryDb } from "#/db";
import { user } from "#/features/auth/schema";
import {
	addColumn,
	createBoard,
	deleteBoard,
	deleteColumn,
	renameColumn,
} from "#/features/board/queries";
import {
	addCard,
	deleteCard,
	moveCard,
	updateCard,
} from "#/features/cards/queries";
import {
	addCardLabel,
	createLabel,
	deleteLabel,
	removeCardLabel,
	updateLabel,
} from "#/features/labels/queries";
import { createTemplate, makeTemplate } from "#/features/templates/queries";

import type { ActivityLine } from "./activity-line";
import { listActivity } from "./queries";
import { cardActivity } from "./schema";

/** A line as short text: who, what, and from what to what. */
const text = ({ userName, kind, from, to }: ActivityLine) =>
	[userName, kind, from, to].filter((part) => part !== null).join(" | ");

describe("Card activity", () => {
	let db: Db;
	const ada = "ada";
	const bob = "bob";
	let garden: string;
	let todo: string;
	let done: string;
	let dig: string;

	async function must<T>(made: Promise<T | undefined>): Promise<T> {
		const value = await made;
		if (value === undefined) throw new Error("nothing was made");
		return value;
	}
	const column = async (name: string) =>
		(await must(addColumn(db, ada, { boardId: garden }, { name }))).id;
	const label = async (name: string) =>
		(
			await must(
				createLabel(db, ada, { boardId: garden }, { name, color: "red" }),
			)
		).id;

	/** The Card's newest lines, newest first. */
	const shown = async (cardId = dig) =>
		(await must(listActivity(db, ada, cardId, "activity"))).lines.map(text);
	/** The same without the last one, "created". */
	const changes = async () => (await shown()).slice(0, -1);
	const rows = async () => (await db.select().from(cardActivity)).length;

	beforeEach(async () => {
		db = await openMemoryDb();
		for (const id of [ada, bob]) {
			await db
				.insert(user)
				.values({ id, name: id, email: `${id}@example.test` });
		}
		garden = (await createBoard(db, ada, { name: "Garden" })).id;
		todo = await column("To do");
		done = await column("Done");
		dig = (await must(addCard(db, ada, todo, { title: "Dig beds" }))).id;
	});

	it("starts with who created the Card, and when", async () => {
		const weeds = await label("Weeds");
		const card = await must(
			addCard(db, ada, todo, {
				title: "Sow peas",
				description: "In rows",
				labelIds: [weeds],
				dueOn: "2027-06-17",
			}),
		);

		const activity = await must(listActivity(db, ada, card.id, "activity"));

		expect(activity.lines.map(text)).toEqual(["ada | created"]);
		expect(activity.lines[0]?.at).toEqual(card.createdAt);
		expect(activity.older).toBeNull();
	});

	it("records a new title, with the old one", async () => {
		await updateCard(db, ada, dig, { title: " Dig the beds " });

		expect(await shown()).toEqual([
			"ada | title | Dig beds | Dig the beds",
			"ada | created",
		]);
	});

	it("records a due date set, changed and removed", async () => {
		await updateCard(db, ada, dig, { dueOn: "2027-06-17" });
		await updateCard(db, ada, dig, { dueOn: "2027-06-18" });
		await updateCard(db, ada, dig, { dueOn: null });

		expect(
			(await must(listActivity(db, ada, dig, "activity"))).lines
				.slice(0, 3)
				.map(({ kind, from, to }) => [kind, from, to]),
		).toEqual([
			["due-date", "2027-06-18", null],
			["due-date", "2027-06-17", "2027-06-18"],
			["due-date", null, "2027-06-17"],
		]);
	});

	it("records each part of an edit that changes several", async () => {
		await updateCard(db, ada, dig, {
			title: "Dig",
			description: "Deep",
			dueOn: "2027-06-17",
		});

		expect((await changes()).sort()).toEqual([
			"ada | description",
			"ada | due-date | 2027-06-17",
			"ada | title | Dig beds | Dig",
		]);
	});

	it("records a move to another Column, by name", async () => {
		await moveCard(db, ada, dig, done, 0);

		expect(await changes()).toEqual(["ada | column | To do | Done"]);
	});

	it("records a Label put on and taken off", async () => {
		const weeds = await label("Weeds");
		await addCardLabel(db, ada, dig, weeds);
		await removeCardLabel(db, ada, dig, weeds);

		expect(await changes()).toEqual([
			"ada | label-removed | Weeds",
			"ada | label-added | Weeds",
		]);
	});

	it("keeps names as they were, after a rename or a delete", async () => {
		const weeds = await label("Weeds");
		await addCardLabel(db, ada, dig, weeds);
		await moveCard(db, ada, dig, done, 0);
		await updateLabel(db, ada, weeds, { name: "Nettles" });
		await renameColumn(db, ada, done, { name: "Finished" });
		await deleteLabel(db, ada, weeds);
		await deleteColumn(db, ada, todo);

		// Nor are those changes to the Board lines of their own.
		expect(await changes()).toEqual([
			"ada | column | To do | Done",
			"ada | label-added | Weeds",
		]);
	});

	it("records nothing for a save that changes nothing", async () => {
		const weeds = await label("Weeds");
		const values = { title: "Dig", description: "Deep", dueOn: "2027-06-17" };
		await updateCard(db, ada, dig, values);
		await addCardLabel(db, ada, dig, weeds);
		const before = await rows();

		await updateCard(db, ada, dig, { ...values, title: "Dig " });
		await updateCard(db, ada, dig, {});
		await addCardLabel(db, ada, dig, weeds);
		await moveCard(db, ada, dig, todo, 0);
		await removeCardLabel(db, ada, dig, await label("Bugs"));

		expect(await rows()).toBe(before);
	});

	it("records nothing for a new place in the same Column", async () => {
		await addCard(db, ada, todo, { title: "Sow peas" });
		await moveCard(db, ada, dig, todo, 1);

		expect(await rows()).toBe(0);
	});

	it("records nothing for a save that fails", async () => {
		await expect(
			updateCard(db, ada, dig, { title: "Dig", dueOn: "2027-02-31" }),
		).rejects.toThrow();
		await expect(
			updateCard(db, ada, dig, { title: "x".repeat(201) }),
		).rejects.toThrow();
		await addCardLabel(db, ada, dig, crypto.randomUUID());
		await moveCard(db, ada, dig, crypto.randomUUID(), 0);

		expect(await rows()).toBe(0);
	});

	it("saves neither the change nor its line when the line can't be saved", async () => {
		const weeds = await label("Weeds");
		// Refuses every line, but not the changes themselves.
		await db.execute(
			`alter table card_activity add constraint broken check (kind = 'x')`,
		);

		await expect(updateCard(db, ada, dig, { title: "Dig" })).rejects.toThrow();
		await expect(moveCard(db, ada, dig, done, 0)).rejects.toThrow();
		await expect(addCardLabel(db, ada, dig, weeds)).rejects.toThrow();

		await db.execute(`alter table card_activity drop constraint broken`);
		await moveCard(db, ada, dig, done, 0);
		await updateCard(db, ada, dig, { title: "Dig" });
		await addCardLabel(db, ada, dig, weeds);
		expect(await changes()).toEqual([
			"ada | label-added | Weeds",
			"ada | title | Dig beds | Dig",
			"ada | column | To do | Done",
		]);
	});

	it("answers for another User's Card as for a missing one, and records nothing", async () => {
		const weeds = await label("Weeds");
		await updateCard(db, bob, dig, { title: "Mine" });
		await moveCard(db, bob, dig, done, 0);
		await addCardLabel(db, bob, dig, weeds);
		await removeCardLabel(db, bob, dig, weeds);

		expect(await rows()).toBe(0);
		expect(await listActivity(db, bob, dig, "activity")).toBeUndefined();
		expect(
			await listActivity(db, ada, crypto.randomUUID(), "activity"),
		).toBeUndefined();
		expect(
			await listActivity(db, ada, "not-an-id", "activity"),
		).toBeUndefined();
	});

	it("has none for a Template's Cards, or on a Template made from the Board", async () => {
		const template = await createTemplate(db, ada, { name: "Season" });
		const holder = { templateId: template.id };
		const spring = await must(addColumn(db, ada, holder, { name: "Spring" }));
		const summer = await must(addColumn(db, ada, holder, { name: "Summer" }));
		const card = await must(addCard(db, ada, spring.id, { title: "Plan" }));
		const tag = await must(
			createLabel(db, ada, holder, { name: "Weeds", color: "red" }),
		);
		await updateCard(db, ada, card.id, { title: "Plan it" });
		await moveCard(db, ada, card.id, summer.id, 0);
		await addCardLabel(db, ada, card.id, tag.id);
		await removeCardLabel(db, ada, card.id, tag.id);

		expect(await rows()).toBe(0);
		expect(await listActivity(db, ada, card.id, "activity")).toBeUndefined();

		await updateCard(db, ada, dig, { title: "Dig" });
		await makeTemplate(db, ada, garden, { name: "Garden" });
		expect(await rows()).toBe(1);
	});

	it.each([
		["Card", () => deleteCard(db, ada, dig)],
		["Column", () => deleteColumn(db, ada, todo)],
		["Board", () => deleteBoard(db, ada, garden)],
		["User", () => db.delete(user).where(eq(user.id, ada))],
	])("goes when its %s is deleted", async (_, remove) => {
		await updateCard(db, ada, dig, { title: "Dig" });
		expect(await rows()).toBe(1);

		await remove();

		expect(await rows()).toBe(0);
	});

	describe("description saves", () => {
		it("show as one, with the newest time, when directly after one another", async () => {
			await updateCard(db, ada, dig, { description: "1" });
			await updateCard(db, ada, dig, { description: "2" });
			await updateCard(db, ada, dig, { title: "Dig" });
			await updateCard(db, ada, dig, { description: "3" });
			await updateCard(db, ada, dig, { description: "4" });
			const saves = await db.select().from(cardActivity);

			const { lines } = await must(listActivity(db, ada, dig, "activity"));

			expect(lines.map(text)).toEqual([
				"ada | description",
				"ada | title | Dig beds | Dig",
				"ada | description",
				"ada | created",
			]);
			expect(lines[0]?.at).toEqual(saves[4]?.createdAt);
			expect(lines[2]?.at).toEqual(saves[1]?.createdAt);
		});
	});

	describe("many lines", () => {
		const at = new Date("2027-01-01T12:00:00Z");
		/** `count` lines, all at the same time: titles "1", "2", … */
		const rename = (count: number) =>
			db.insert(cardActivity).values(
				Array.from({ length: count }, (_, i) => ({
					cardId: dig,
					userId: ada,
					kind: "title" as const,
					from: `${i}`,
					to: `${i + 1}`,
					createdAt: at,
				})),
			);
		/** Every page's lines, by their new title, or "created". */
		async function pages(): Promise<string[][]> {
			const all: string[][] = [];
			let before: number | undefined;
			do {
				const page = await must(listActivity(db, ada, dig, "activity", before));
				all.push(page.lines.map((line) => line.to ?? line.kind));
				before = page.older ?? undefined;
			} while (before !== undefined);
			return all;
		}
		const counted = (from: number, to: number) =>
			Array.from({ length: from - to + 1 }, (_, i) => `${from - i}`);

		it("comes 50 lines at a time, none skipped or repeated at the same time", async () => {
			await rename(120);

			expect(await pages()).toEqual([
				counted(120, 71),
				counted(70, 21),
				[...counted(20, 1), "created"],
			]);
		});

		it.each([
			[49, [[...counted(49, 1), "created"]]],
			[50, [counted(50, 1), ["created"]]],
		])("counts created as a line, after %i others", async (count, expected) => {
			await rename(count);

			expect(await pages()).toEqual(expected);
		});

		it("counts description saves that show as one as one line, across pages", async () => {
			await rename(30);
			await db.insert(cardActivity).values(
				Array.from({ length: 60 }, () => ({
					cardId: dig,
					userId: ada,
					kind: "description" as const,
				})),
			);
			await rename(49);

			expect(await pages()).toEqual([
				[...counted(49, 1), "description"],
				[...counted(30, 1), "created"],
			]);
		});

		it("keeps its place when a line is added between two pages", async () => {
			await rename(60);
			const first = await must(listActivity(db, ada, dig, "activity"));
			await updateCard(db, ada, dig, { title: "New" });

			const second = await must(
				listActivity(db, ada, dig, "activity", first.older ?? undefined),
			);

			expect(second.lines[0]?.to).toBe("10");
		});

		it("answers a place that isn't one as a missing Card", async () => {
			expect(
				await listActivity(db, ada, dig, "activity", Number.NaN),
			).toBeUndefined();
			expect(await listActivity(db, ada, dig, "activity", 1.5)).toBeUndefined();
		});
	});
});
