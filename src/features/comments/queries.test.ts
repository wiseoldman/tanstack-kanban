// @vitest-environment node
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { type Db, openMemoryDb } from "#/db";
import type { ActivityShow } from "#/features/activity/activity-line";
import { listActivity } from "#/features/activity/queries";
import { cardActivity } from "#/features/activity/schema";
import { user } from "#/features/auth/schema";
import {
	addColumn,
	createBoard,
	deleteBoard,
	deleteColumn,
} from "#/features/board/queries";
import { addCard, deleteCard, updateCard } from "#/features/cards/queries";
import { PlannedError } from "#/features/errors/planned-error";
import {
	createBoardFromTemplate,
	createTemplate,
	makeTemplate,
} from "#/features/templates/queries";

import { addComment, deleteComment, editComment } from "./queries";
import { cardComment } from "./schema";

describe("Comments on a Card", () => {
	let db: Db;
	const ada = "ada";
	const bob = "bob";
	let garden: string;
	let todo: string;
	let dig: string;

	async function must<T>(made: Promise<T | undefined>): Promise<T> {
		const value = await made;
		if (value === undefined) throw new Error("nothing was made");
		return value;
	}
	const comment = (body: string, cardId = dig) =>
		must(addComment(db, ada, cardId, body));
	const rename = (title: string) => updateCard(db, ada, dig, { title });

	/** Every page's lines: a comment's text, a new title, or "created". */
	async function pages(show: ActivityShow, cardId = dig): Promise<string[][]> {
		const all: string[][] = [];
		let before: number | undefined;
		do {
			const page = await must(listActivity(db, ada, cardId, show, before));
			all.push(page.lines.map((line) => line.to ?? line.kind));
			before = page.older ?? undefined;
		} while (before !== undefined);
		return all;
	}
	const rows = async () => (await db.select().from(cardComment)).length;

	beforeEach(async () => {
		db = await openMemoryDb();
		for (const id of [ada, bob]) {
			await db
				.insert(user)
				.values({ id, name: id, email: `${id}@example.test` });
		}
		garden = (await createBoard(db, ada, { name: "Garden" })).id;
		todo = (
			await must(addColumn(db, ada, { boardId: garden }, { name: "To do" }))
		).id;
		dig = (await must(addCard(db, ada, todo, { title: "Dig beds" }))).id;
	});

	it("shows a comment with who wrote it, when, and its Markdown", async () => {
		const before = Date.now();
		await comment("Use the **fork**.\n\n- Not the spade");

		const { lines, older } = await must(listActivity(db, ada, dig, "comments"));

		expect(lines).toEqual([
			{
				id: expect.any(String),
				kind: "comment",
				userName: "ada",
				from: null,
				to: "Use the **fork**.\n\n- Not the spade",
				at: expect.any(Date),
				edited: false,
			},
		]);
		expect(lines[0]?.at.getTime()).toBeGreaterThan(before - 1000);
		expect(older).toBeNull();
	});

	it("has comments and activity apart, and together in the order they happened", async () => {
		await comment("One");
		await rename("Dig");
		await comment("Two");

		expect(await pages("all")).toEqual([["Two", "Dig", "One", "created"]]);
		expect(await pages("activity")).toEqual([["Dig", "created"]]);
		expect(await pages("comments")).toEqual([["Two", "One"]]);
	});

	it("adds nothing to the activity", async () => {
		await comment("One");

		expect(await db.select().from(cardActivity)).toEqual([]);
	});

	it("keeps each Card's comments to itself", async () => {
		const other = (await must(addCard(db, ada, todo, { title: "Sow" }))).id;
		await comment("On the other", other);

		expect(await pages("comments")).toEqual([[]]);
		expect(await pages("comments", other)).toEqual([["On the other"]]);
	});

	it("leaves out blank lines around the text", async () => {
		await comment("\n  \n  One\n\nTwo \n\n");

		expect(await pages("comments")).toEqual([["  One\n\nTwo"]]);
	});

	it.each([
		"",
		"  \n\t\n",
		"-",
		"> \n> - ",
		"1. ",
		"```\n\n```",
		"```js\n```",
		"<!---->",
	])("refuses a blank one: %j", async (blank) => {
		const failure = addComment(db, ada, dig, blank);

		await expect(failure).rejects.toThrow(PlannedError);
		await expect(failure).rejects.toThrow("A comment can't be blank");
		expect(await rows()).toBe(0);
	});

	it.each(["1", "?", "\\-", "---", "- [ ]", "`x`", "<br>", "```\n-\n```"])(
		"takes a short one: %j",
		async (short) => {
			await comment(short);

			expect(await pages("comments")).toEqual([[short]]);
		},
	);

	it("takes 10,000 characters and refuses one more", async () => {
		await comment("x".repeat(10_000));

		const failure = addComment(db, ada, dig, "x".repeat(10_001));
		await expect(failure).rejects.toThrow(PlannedError);
		await expect(failure).rejects.toThrow(
			"A comment can have at most 10,000 characters",
		);
		expect(await rows()).toBe(1);
	});

	it("refuses a null character", async () => {
		const failure = addComment(db, ada, dig, "One\0");

		await expect(failure).rejects.toThrow(PlannedError);
		await expect(failure).rejects.toThrow(
			"A comment can't contain a null character",
		);
	});

	it("answers for another User's Card as for a missing one", async () => {
		await comment("Mine");
		for (const [owner, cardId] of [
			[bob, dig],
			[ada, crypto.randomUUID()],
			[ada, "not-an-id"],
		] as const) {
			expect(await addComment(db, owner, cardId, "Hi")).toBeUndefined();
			for (const show of ["all", "comments"] as const) {
				expect(await listActivity(db, owner, cardId, show)).toBeUndefined();
			}
		}
		expect(await rows()).toBe(1);
	});

	it("isn't on a Template's Cards, nor copied to or from a Template", async () => {
		const template = await createTemplate(db, ada, { name: "Season" });
		const spring = await must(
			addColumn(db, ada, { templateId: template.id }, { name: "Spring" }),
		);
		const plan = await must(addCard(db, ada, spring.id, { title: "Plan" }));
		expect(await addComment(db, ada, plan.id, "Hi")).toBeUndefined();

		await comment("Mine");
		const made = await must(makeTemplate(db, ada, garden, { name: "Garden" }));
		await createBoardFromTemplate(db, ada, {
			name: "Next",
			templateId: made.id,
		});
		expect(await rows()).toBe(1);
	});

	it.each([
		["Card", () => deleteCard(db, ada, dig)],
		["Column", () => deleteColumn(db, ada, todo)],
		["Board", () => deleteBoard(db, ada, garden)],
		["User", () => db.delete(user).where(eq(user.id, ada))],
	])("goes when its %s is deleted", async (_, remove) => {
		await comment("One");

		await remove();

		expect(await rows()).toBe(0);
	});

	describe("editing and deleting", () => {
		const lines = async () =>
			(await must(listActivity(db, ada, dig, "comments"))).lines;

		it("changes the text, says it is edited, and keeps its place and time", async () => {
			const { id } = await comment("One");
			await comment("Two");
			const before = (await lines())[1];

			expect(await editComment(db, ada, `${id}`, "\n**Uno**\n")).toBe(true);

			const after = await lines();
			expect(after.map(({ to, edited }) => [to, edited])).toEqual([
				["Two", false],
				["**Uno**", true],
			]);
			expect(after[1]).toEqual({ ...before, to: "**Uno**", edited: true });
		});

		it("isn't edited by saving the same text", async () => {
			const { id } = await comment("One");

			expect(await editComment(db, ada, `${id}`, "One\n\n")).toBe(true);
			expect((await lines())[0]?.edited).toBe(false);

			await editComment(db, ada, `${id}`, "Two");
			const [edited] = await db.select().from(cardComment);
			await editComment(db, ada, `${id}`, "Two");
			expect(await db.select().from(cardComment)).toEqual([edited]);
		});

		it.each([
			["- ", "A comment can't be blank"],
			["x".repeat(10_001), "A comment can have at most 10,000 characters"],
			["One\0", "A comment can't contain a null character"],
		])("refuses what can't be posted either: %.10j", async (text, message) => {
			const { id } = await comment("One");

			const failure = editComment(db, ada, `${id}`, text);

			await expect(failure).rejects.toThrow(PlannedError);
			await expect(failure).rejects.toThrow(message);
			expect(await pages("comments")).toEqual([["One"]]);
		});

		it("deletes one for good", async () => {
			const { id } = await comment("One");
			await comment("Two");

			expect(await deleteComment(db, ada, `${id}`)).toBe(true);

			expect(await pages("comments")).toEqual([["Two"]]);
			expect(await deleteComment(db, ada, `${id}`)).toBe(false);
		});

		it("adds nothing to the activity", async () => {
			const { id } = await comment("One");
			await editComment(db, ada, `${id}`, "Two");
			await deleteComment(db, ada, `${id}`);

			expect(await db.select().from(cardActivity)).toEqual([]);
		});

		it("answers for another User's comment as for a missing one", async () => {
			const { id } = await comment("Mine");
			for (const [owner, commentId] of [
				[bob, `${id}`],
				[ada, `${id + 1}`],
				[ada, "not-an-id"],
				[ada, ""],
				[ada, "1e400"],
				[ada, "99999999999999999999"],
			] as const) {
				expect(await editComment(db, owner, commentId, "Hi")).toBe(false);
				expect(await deleteComment(db, owner, commentId)).toBe(false);
			}
			expect(await pages("comments")).toEqual([["Mine"]]);
		});
	});

	describe("many", () => {
		const at = new Date("2027-01-01T12:00:00Z");
		const numbers = (from: number, to: number) =>
			Array.from({ length: to - from + 1 }, (_, i) => `${from + i}`);
		/** Comments "from" to "to", all at the same time. */
		const comments = (from: number, to: number) =>
			db.insert(cardComment).values(
				numbers(from, to).map((body) => ({
					cardId: dig,
					userId: ada,
					body,
					createdAt: at,
				})),
			);
		/** New titles likewise. */
		const renames = (from: number, to: number) =>
			db.insert(cardActivity).values(
				numbers(from, to).map((title) => ({
					cardId: dig,
					userId: ada,
					kind: "title" as const,
					from: "Old",
					to: title,
					createdAt: at,
				})),
			);
		const down = (from: number, to: number) => numbers(to, from).reverse();

		it("come 50 at a time with the activity, none skipped or repeated at the same time", async () => {
			await comments(1, 30);
			await renames(31, 70);
			await comments(71, 120);

			expect(await pages("all")).toEqual([
				down(120, 71),
				down(70, 21),
				[...down(20, 1), "created"],
			]);
			expect(await pages("comments")).toEqual([
				[...down(120, 71)],
				down(30, 1),
			]);
			expect(await pages("activity")).toEqual([[...down(70, 31), "created"]]);
		});

		it("don't promise older ones after the last 50", async () => {
			await comments(1, 50);

			expect(await pages("comments")).toEqual([down(50, 1)]);
			expect(await pages("all")).toEqual([down(50, 1), ["created"]]);
		});

		it("keep their place when one is added between two pages", async () => {
			await comments(1, 60);
			const first = await must(listActivity(db, ada, dig, "all"));
			await comment("New");
			await rename("Newer");

			const second = await must(
				listActivity(db, ada, dig, "all", first.older ?? undefined),
			);

			expect(second.lines[0]?.to).toBe("10");
		});
	});
});
