// @vitest-environment node

import { beforeAll, describe, expect, it } from "vitest";

import { type Db, openMemoryDb } from "#/db";
import { user } from "#/features/auth/schema";
import {
	addColumn,
	createBoard,
	renameBoard,
	renameColumn,
} from "#/features/board/queries";
import { addCard, updateCard } from "#/features/cards/queries";
import { createLabel, updateLabel } from "#/features/labels/queries";
import { renameUser } from "#/features/settings/queries";
import { createTemplate, renameTemplate } from "#/features/templates/queries";

import { PlannedError } from "./planned-error";

const BAD = "Home\0work";

describe("Text with a null character is refused", () => {
	let db: Db;
	const ada = "ada";
	let boardId: string;
	let columnId: string;
	let cardId: string;
	let labelId: string;
	let templateId: string;

	beforeAll(async () => {
		db = await openMemoryDb();
		await db
			.insert(user)
			.values({ id: ada, name: ada, email: "ada@example.test" });
		boardId = (await createBoard(db, ada, { name: "Home" })).id;
		templateId = (await createTemplate(db, ada, { name: "Trip" })).id;
		const column = await addColumn(db, ada, { boardId }, { name: "To do" });
		columnId = column?.id ?? "";
		const card = await addCard(db, ada, columnId, { title: "Paint" });
		cardId = card?.id ?? "";
		const label = await createLabel(
			db,
			ada,
			{ boardId },
			{ name: "Urgent", color: "red" },
		);
		labelId = label?.id ?? "";
	});

	const writes: Array<[string, () => Promise<unknown>, string]> = [
		["a new Board", () => createBoard(db, ada, { name: BAD }), "A Board name"],
		[
			"a renamed Board",
			() => renameBoard(db, ada, boardId, { name: BAD }),
			"A Board name",
		],
		[
			"a new Template",
			() => createTemplate(db, ada, { name: BAD }),
			"A Template name",
		],
		[
			"a renamed Template",
			() => renameTemplate(db, ada, templateId, { name: BAD }),
			"A Template name",
		],
		[
			"a new Column",
			() => addColumn(db, ada, { boardId }, { name: BAD }),
			"A Column name",
		],
		[
			"a renamed Column",
			() => renameColumn(db, ada, columnId, { name: BAD }),
			"A Column name",
		],
		[
			"a new Card's title",
			() => addCard(db, ada, columnId, { title: BAD }),
			"A Card title",
		],
		[
			"a new Card's description",
			() => addCard(db, ada, columnId, { title: "Ok", description: BAD }),
			"A Card description",
		],
		[
			"a changed Card title",
			() => updateCard(db, ada, cardId, { title: BAD }),
			"A Card title",
		],
		[
			"a changed Card description",
			() => updateCard(db, ada, cardId, { description: BAD }),
			"A Card description",
		],
		[
			"a new Label",
			() => createLabel(db, ada, { boardId }, { name: BAD, color: "red" }),
			"A Label name",
		],
		[
			"a renamed Label",
			() => updateLabel(db, ada, labelId, { name: BAD }),
			"A Label name",
		],
	];

	it.each(writes)("in %s", async (_what, write, subject) => {
		const error = await write().catch((thrown: unknown) => thrown);
		expect(error).toBeInstanceOf(PlannedError);
		expect(error).toMatchObject({
			message: `${subject} can't contain a null character`,
		});
	});

	it("in a display name", async () => {
		await expect(renameUser(db, ada, BAD)).rejects.toThrow(
			"Display name can't contain a null character",
		);
	});
});
