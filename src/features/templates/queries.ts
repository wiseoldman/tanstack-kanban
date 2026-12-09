import { eq, type SQLWrapper, sql } from "drizzle-orm";

// Relative `.ts` imports so Node can load this file directly, like the
// Board queries it builds on.
import type { Db } from "../../db.ts";
import { keyBetween } from "../board/position.ts";
import { boardName } from "../board/queries.ts";
import { type Board, board, boardColumn } from "../board/schema.ts";
import { card } from "../cards/schema.ts";
import { cardLabel, label } from "../labels/schema.ts";
import { findBuiltinTemplate, type TemplateContents } from "./builtin.ts";

/**
 * A new Board owned by the User with a copy of the built-in Template's
 * contents, or undefined when there is no built-in Template with that id.
 * The name follows `createBoard`'s rules.
 */
export async function createBoardFromTemplate(
	db: Db,
	ownerId: string,
	values: { name: string; templateId: string },
): Promise<Board | undefined> {
	const template = findBuiltinTemplate(values.templateId);
	if (!template) return undefined;
	return copyContents(db, ownerId, { name: values.name }, template.contents);
}

/**
 * A new Board owned by the User with a copy of `contents`: its Columns and
 * their Cards in order, its Labels, and which Labels each Card carries,
 * each Label under a new id. The Board is independent of where the contents
 * came from. The name follows `createBoard`'s rules; a Card naming a Label
 * that isn't in `contents` throws.
 *
 * All of it is one SQL statement, so it is all written or none of it is,
 * on Neon over HTTP too, which has no transactions: the ids are made here,
 * so every row can be inserted at once.
 */
export async function copyContents(
	db: Db,
	ownerId: string,
	values: { name: string },
	contents: TemplateContents,
): Promise<Board> {
	const name = boardName(values.name);
	const boardId = crypto.randomUUID();

	const labelIds = new Map(
		contents.labels.map((source) => [source.id, crypto.randomUUID()]),
	);
	const labels = contents.labels.map((source) => ({
		id: labelIds.get(source.id) as string,
		boardId,
		name: source.name,
		color: source.color,
	}));

	const columns: Array<typeof boardColumn.$inferInsert> = [];
	const cards: Array<typeof card.$inferInsert> = [];
	const links: Array<typeof cardLabel.$inferInsert> = [];
	let columnPosition: string | null = null;
	for (const sourceColumn of contents.columns) {
		const columnId = crypto.randomUUID();
		columnPosition = keyBetween(columnPosition, null);
		columns.push({
			id: columnId,
			boardId,
			name: sourceColumn.name,
			position: columnPosition,
		});
		let cardPosition: string | null = null;
		for (const sourceCard of sourceColumn.cards) {
			const cardId = crypto.randomUUID();
			cardPosition = keyBetween(cardPosition, null);
			cards.push({
				id: cardId,
				columnId,
				title: sourceCard.title,
				description: sourceCard.description ?? "",
				position: cardPosition,
			});
			for (const sourceLabelId of new Set(sourceCard.labelIds ?? [])) {
				const labelId = labelIds.get(sourceLabelId);
				if (!labelId) {
					throw new Error(`A Card carries a missing Label: ${sourceLabelId}`);
				}
				links.push({ cardId, labelId });
			}
		}
	}

	// One statement: the Board is the main insert, and the rest go in
	// data-modifying CTEs, which run whether or not anything reads them.
	// Foreign keys are checked at the end of the statement, so children go
	// in alongside their parents. Drizzle puts each insert in parentheses.
	const ctes: SQLWrapper[] = [];
	if (columns.length) {
		ctes.push(sql`copied_columns as ${db.insert(boardColumn).values(columns)}`);
	}
	if (labels.length)
		ctes.push(sql`copied_labels as ${db.insert(label).values(labels)}`);
	if (cards.length)
		ctes.push(sql`copied_cards as ${db.insert(card).values(cards)}`);
	if (links.length) {
		ctes.push(sql`copied_card_labels as ${db.insert(cardLabel).values(links)}`);
	}
	const insertBoard = db.insert(board).values({ id: boardId, name, ownerId });
	await db.execute(
		ctes.length
			? sql`with ${sql.join(ctes, sql`, `)} ${insertBoard.getSQL()}`
			: insertBoard.getSQL(),
	);

	const [created] = await db.select().from(board).where(eq(board.id, boardId));
	if (!created) throw new Error("Copying into a new Board returned no Board");
	return created;
}
