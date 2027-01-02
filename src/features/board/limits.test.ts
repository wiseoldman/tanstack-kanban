// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";

import { type Db, openMemoryDb } from "#/db";
import { user } from "#/features/auth/schema";
import { addCard, listCards, updateCard } from "#/features/cards/queries";
import { card } from "#/features/cards/schema";
import { addComment } from "#/features/comments/queries";
import { cardComment } from "#/features/comments/schema";
import {
	createLabel,
	deleteLabel,
	listLabels,
} from "#/features/labels/queries";
import {
	copyContents,
	createBoardFromTemplate,
	createTemplate,
	listTemplates,
	makeTemplate,
} from "#/features/templates/queries";
import { template } from "#/features/templates/schema";
import { defaultWorkspace } from "#/features/workspaces/queries";

import type { Holder } from "./holder";
import {
	addColumn,
	archiveBoard,
	createBoard,
	deleteBoard,
	listBoards,
	listColumns,
	renameBoard,
} from "./queries";
import { board, boardColumn } from "./schema";

const NO_MORE_BOARDS = "You can have at most 50 boards, archived ones included";
const NO_MORE_TEMPLATES = "You can have at most 20 templates";
const NO_MORE_COLUMNS = "A board or template can have at most 30 columns";
const NO_MORE_LABELS = "A board or template can have at most 50 labels";
const NO_MORE_CARDS =
	"You can have at most 5,000 cards across your boards and templates";
const NO_MORE_COMMENTS =
	"You can have at most 5,000 comments across your cards.";

describe("Limits on what a User can create", () => {
	let db: Db;
	let ada: string;
	let bob: string;

	beforeEach(async () => {
		db = await openMemoryDb();
		ada = await addUser("ada");
		bob = await addUser("bob");
	});

	async function addUser(id: string): Promise<string> {
		await db.insert(user).values({ id, name: id, email: `${id}@example.test` });
		return id;
	}

	const numbers = (count: number) =>
		Array.from({ length: count }, (_, i) => i + 100);

	// These fill a User up with plain inserts, which know no limits, so a test
	// can also start past one.
	async function giveBoards(ownerId: string, count: number) {
		const { id: workspaceId } = await defaultWorkspace(db, ownerId);
		await db.insert(board).values(
			numbers(count).map((n) => ({
				name: "B",
				ownerId,
				workspaceId,
				key: `Z${n}`,
			})),
		);
	}

	async function giveTemplates(ownerId: string, count: number) {
		const { id: workspaceId } = await defaultWorkspace(db, ownerId);
		await db
			.insert(template)
			.values(numbers(count).map(() => ({ name: "T", ownerId, workspaceId })));
	}

	/** Cards in a Column of a Template of their own; returns that Template's id. */
	async function giveCards(ownerId: string, count: number): Promise<string> {
		const { id } = await createTemplate(db, ownerId, { name: "Full" });
		const columnId = await columnOn(ownerId, { templateId: id });
		await db.insert(card).values(
			numbers(count).map((n) => ({
				columnId,
				title: `Card ${n}`,
				position: `p${n}`,
			})),
		);
		return id;
	}

	async function giveColumns(holder: Holder, count: number) {
		await db.insert(boardColumn).values(
			numbers(count).map((n) => ({
				...holder,
				name: "C",
				position: `a${n}v`,
			})),
		);
	}

	async function columnOn(ownerId: string, holder: Holder): Promise<string> {
		const created = await addColumn(db, ownerId, holder, { name: "To do" });
		if (!created) throw new Error("no Column");
		return created.id;
	}

	const newBoard = async (ownerId = ada) =>
		(await createBoard(db, ownerId, { name: "Garden" })).id;

	describe("Boards", () => {
		it("allows 50, archived ones included, and refuses the next", async () => {
			await archiveBoard(db, ada, await newBoard());
			await giveBoards(ada, 48);

			await createBoard(db, ada, { name: "Fiftieth" });

			await expect(createBoard(db, ada, { name: "Next" })).rejects.toThrow(
				NO_MORE_BOARDS,
			);
			expect(await listBoards(db, ada)).toHaveLength(50);
			// Another User has a limit of their own.
			await createBoard(db, bob, { name: "Bob's" });
		});

		it("counts a Board made from a Template", async () => {
			await giveBoards(ada, 49);
			const values = { name: "Copy", templateId: "basic" };

			await createBoardFromTemplate(db, ada, values);

			await expect(createBoardFromTemplate(db, ada, values)).rejects.toThrow(
				NO_MORE_BOARDS,
			);
			expect(await listBoards(db, ada)).toHaveLength(50);
		});

		it("lets a User past the limit rename and delete, but not add", async () => {
			const id = await newBoard();
			await giveBoards(ada, 51);

			expect(await renameBoard(db, ada, id, { name: "Yard" })).toMatchObject({
				name: "Yard",
			});
			expect(await deleteBoard(db, ada, id)).toBe(true);
			await expect(newBoard()).rejects.toThrow(NO_MORE_BOARDS);
			expect(await listBoards(db, ada)).toHaveLength(51);
		});
	});

	describe("Templates", () => {
		it("allows 20 and refuses the next", async () => {
			await giveTemplates(ada, 19);

			await createTemplate(db, ada, { name: "Twentieth" });

			await expect(createTemplate(db, ada, { name: "Next" })).rejects.toThrow(
				NO_MORE_TEMPLATES,
			);
			expect(await listTemplates(db, ada)).toHaveLength(20);
			await createTemplate(db, bob, { name: "Bob's" });
		});

		it("counts a Template made from a Board", async () => {
			const boardId = await newBoard();
			await giveTemplates(ada, 19);

			await makeTemplate(db, ada, boardId, { name: "Twentieth" });

			await expect(
				makeTemplate(db, ada, boardId, { name: "Next" }),
			).rejects.toThrow(NO_MORE_TEMPLATES);
			expect(await listTemplates(db, ada)).toHaveLength(20);
		});
	});

	/** A Board and a Template of Ada's: Columns and Labels work the same on both. */
	const holders: Array<[string, () => Promise<Holder>]> = [
		["Board", async () => ({ boardId: await newBoard() })],
		[
			"Template",
			async () => ({
				templateId: (await createTemplate(db, ada, { name: "Plan" })).id,
			}),
		],
	];

	describe("Columns", () => {
		it.each(holders)(
			"allows 30 on a %s and refuses the next",
			async (_, make) => {
				const holder = await make();
				await giveColumns(holder, 29);

				await columnOn(ada, holder);

				await expect(columnOn(ada, holder)).rejects.toThrow(NO_MORE_COLUMNS);
				expect(await listColumns(db, ada, holder)).toHaveLength(30);
				await columnOn(ada, { boardId: await newBoard() });
			},
		);

		it("refuses to copy a Board that has more", async () => {
			const boardId = await newBoard();
			await giveColumns({ boardId }, 31);

			await expect(
				makeTemplate(db, ada, boardId, { name: "Copy" }),
			).rejects.toThrow(NO_MORE_COLUMNS);
			expect(await listTemplates(db, ada)).toEqual([]);
		});
	});

	describe("Labels", () => {
		const label = (holder: Holder, n: number) =>
			createLabel(db, ada, holder, { name: `Label ${n}`, color: "red" });

		it.each(holders)(
			"allows 50 on a %s and refuses the next",
			async (_, make) => {
				const holder = await make();
				for (let n = 1; n <= 50; n++) await label(holder, n);

				await expect(label(holder, 51)).rejects.toThrow(NO_MORE_LABELS);

				const labels = await listLabels(db, ada, holder);
				expect(labels).toHaveLength(50);
				// Deleting one makes room for another.
				await deleteLabel(db, ada, labels[0]?.id ?? "");
				expect(await label(holder, 51)).toMatchObject({ name: "Label 51" });
			},
		);

		it("refuses to copy contents that have more", async () => {
			const labels = numbers(51).map((n) => ({
				id: `${n}`,
				name: `Label ${n}`,
				color: "red" as const,
			}));

			await expect(
				copyContents(db, ada, { name: "Copy" }, { labels, columns: [] }),
			).rejects.toThrow(NO_MORE_LABELS);
			expect(await listBoards(db, ada)).toEqual([]);
		});
	});

	it("allows a copy with exactly as many Columns and Labels as fit", async () => {
		const made = await copyContents(
			db,
			ada,
			{ name: "Copy" },
			{
				labels: numbers(50).map((n) => ({
					id: `${n}`,
					name: `Label ${n}`,
					color: "red",
				})),
				columns: numbers(30).map((n) => ({ name: `Column ${n}`, cards: [] })),
			},
		);

		const holder = { boardId: made.id };
		expect(await listColumns(db, ada, holder)).toHaveLength(30);
		expect(await listLabels(db, ada, holder)).toHaveLength(50);
	});

	describe("Cards", () => {
		it("allows 5,000 across Boards and Templates and refuses the next", async () => {
			await giveCards(ada, 4999);
			const boardId = await newBoard();
			const columnId = await columnOn(ada, { boardId });

			const last = await addCard(db, ada, columnId, { title: "Last" });

			await expect(
				addCard(db, ada, columnId, { title: "Next" }),
			).rejects.toThrow(NO_MORE_CARDS);
			expect(await listCards(db, ada, { boardId })).toHaveLength(1);
			// What is there can still be edited, and another User isn't affected.
			expect(
				await updateCard(db, ada, last?.id ?? "", { title: "Edited" }),
			).toMatchObject({ title: "Edited" });
			const bobs = await columnOn(bob, { boardId: await newBoard(bob) });
			expect(await addCard(db, bob, bobs, { title: "Bob's" })).toBeDefined();
		});

		it("allows a copy that just fits, and refuses one a Card too big", async () => {
			await giveCards(ada, 4996);
			const boardId = await newBoard();
			const columnId = await columnOn(ada, { boardId });
			await addCard(db, ada, columnId, { title: "One" });
			await addCard(db, ada, columnId, { title: "Two" });

			const made = await makeTemplate(db, ada, boardId, { name: "Fits" });

			expect(made).toBeDefined();
			await expect(
				makeTemplate(db, ada, boardId, { name: "Too big" }),
			).rejects.toThrow(NO_MORE_CARDS);
			await expect(
				createBoardFromTemplate(db, ada, {
					name: "Too big",
					templateId: made?.id ?? "",
				}),
			).rejects.toThrow(NO_MORE_CARDS);
			expect(await listTemplates(db, ada)).toHaveLength(2);
			expect(await listBoards(db, ada)).toHaveLength(1);
		});

		it("lets a User past the limit copy what holds no Cards", async () => {
			await giveCards(ada, 5001);

			expect(
				await createBoardFromTemplate(db, ada, {
					name: "Empty",
					templateId: "basic",
				}),
			).toBeDefined();
		});
	});

	describe("Comments", () => {
		async function cardOf(ownerId: string): Promise<string> {
			const columnId = await columnOn(ownerId, {
				boardId: await newBoard(ownerId),
			});
			const added = await addCard(db, ownerId, columnId, { title: "Dig" });
			return added?.id ?? "";
		}
		const giveComments = (cardId: string, count: number) =>
			db
				.insert(cardComment)
				.values(
					numbers(count).map((n) => ({ cardId, userId: ada, body: `${n}` })),
				);

		it("allows 5,000 across Cards and refuses the next", async () => {
			const full = await cardOf(ada);
			const other = await cardOf(ada);
			await giveComments(full, 4999);

			expect(await addComment(db, ada, other, "Last")).toBeDefined();

			await expect(addComment(db, ada, other, "Next")).rejects.toThrow(
				NO_MORE_COMMENTS,
			);
			expect(await db.$count(cardComment)).toBe(5000);
			// Another User has a limit of their own.
			expect(await addComment(db, bob, await cardOf(bob), "Hi")).toBeDefined();
		});

		it("refuses one from a User past the limit", async () => {
			const cardId = await cardOf(ada);
			await giveComments(cardId, 5001);

			await expect(addComment(db, ada, cardId, "Next")).rejects.toThrow(
				NO_MORE_COMMENTS,
			);
		});
	});
});
