import {
	and,
	desc,
	eq,
	getTableColumns,
	type SQL,
	type SQLWrapper,
	sql,
} from "drizzle-orm";

// Relative `.ts` imports so Node can load this file directly, like the
// Board queries it builds on.
import type { Db } from "../../db.ts";
import { BOARD_NAME_MAX_LENGTH } from "../board/board-name.ts";
import { type Holder, isUuid, ownsHolder } from "../board/holder.ts";
import { checkRoomForCopy, checkUserHasRoom } from "../board/limit-checks.ts";
import { keyBetween } from "../board/position.ts";
import {
	boardName,
	cleanName,
	findBoard,
	withNewBoardKey,
} from "../board/queries.ts";
import { type Board, board, boardColumn } from "../board/schema.ts";
import { readView } from "../board/view.ts";
import { card } from "../cards/schema.ts";
import { cardLabel, label } from "../labels/schema.ts";
import { inWorkspace, targetWorkspace } from "../workspaces/queries.ts";
import { findBuiltinTemplate, type TemplateContents } from "./builtin.ts";
import { type Template, template } from "./schema.ts";

/** An own Template as lists and pickers show it. */
export type TemplateSummary = Template & {
	columnCount: number;
	labelCount: number;
};

/**
 * The User's own Templates, newest first, each with how much it holds. With
 * `workspaceId`, only those in that Workspace.
 */
export async function listTemplates(
	db: Db,
	ownerId: string,
	{ workspaceId }: { workspaceId?: string } = {},
): Promise<TemplateSummary[]> {
	const held =
		workspaceId === undefined
			? undefined
			: inWorkspace(template.workspaceId, workspaceId);
	// Spelled out with the table's name: in a one-table select Drizzle writes
	// `template.id` as a bare "id", which the subquery would read as its own.
	const templateId = sql`"template"."id"`;
	return db
		.select({
			...getTableColumns(template),
			columnCount:
				sql<number>`(select count(*) from ${boardColumn} where ${boardColumn.templateId} = ${templateId})`.mapWith(
					Number,
				),
			labelCount:
				sql<number>`(select count(*) from ${label} where ${label.templateId} = ${templateId})`.mapWith(
					Number,
				),
		})
		.from(template)
		.where(and(eq(template.ownerId, ownerId), held))
		.orderBy(desc(template.createdAt), desc(template.createdSeq));
}

/**
 * A new, empty Template owned by the User, in the Workspace `workspaceId`
 * (their oldest without one; `targetWorkspace`). Names follow `createBoard`'s
 * rules: trimmed, may repeat, and blank or too long throws, and so
 * does one Template more than the User can have (board/limits.ts).
 */
export async function createTemplate(
	db: Db,
	ownerId: string,
	values: { name: string; workspaceId?: string },
): Promise<Template> {
	const name = templateName(values.name);
	const { id: workspaceId } = await targetWorkspace(
		db,
		ownerId,
		values.workspaceId,
	);
	await checkUserHasRoom(db, ownerId, "templates");
	const [created] = await db
		.insert(template)
		.values({ name, ownerId, workspaceId })
		.returning();
	if (!created) throw new Error("Inserting a Template returned no row");
	return created;
}

/** The User's own Template with this id, or undefined if it is missing or not theirs. */
export async function findTemplate(
	db: Db,
	ownerId: string,
	templateId: string,
): Promise<Template | undefined> {
	if (!isUuid(templateId)) return undefined;
	const [found] = await db
		.select()
		.from(template)
		.where(owned(ownerId, templateId));
	return found;
}

/**
 * The User's Template renamed, or undefined when it is missing or not
 * theirs. Names follow `createTemplate`'s rules.
 */
export async function renameTemplate(
	db: Db,
	ownerId: string,
	templateId: string,
	values: { name: string },
): Promise<Template | undefined> {
	const name = templateName(values.name);
	if (!isUuid(templateId)) return undefined;
	const [renamed] = await db
		.update(template)
		.set({ name })
		.where(owned(ownerId, templateId))
		.returning();
	return renamed;
}

/**
 * Deletes the User's Template for good, with its Columns, Cards and Labels
 * (the foreign keys cascade), and says whether there was one to delete.
 * Boards made from it are copies, so they stay as they are.
 */
export async function deleteTemplate(
	db: Db,
	ownerId: string,
	templateId: string,
): Promise<boolean> {
	if (!isUuid(templateId)) return false;
	const deleted = await db
		.delete(template)
		.where(owned(ownerId, templateId))
		.returning({ id: template.id });
	return deleted.length > 0;
}

function owned(ownerId: string, templateId: string) {
	return and(eq(template.id, templateId), eq(template.ownerId, ownerId));
}

function templateName(raw: string): string {
	return cleanName(raw, "Template", BOARD_NAME_MAX_LENGTH);
}

/**
 * A new Board owned by the User with a copy of a Template's contents: a
 * built-in Template's when `templateId` is one's id, otherwise the User's
 * own Template's. Undefined when there is no such Template, or it is
 * another User's. The name follows `createBoard`'s rules.
 */
export async function createBoardFromTemplate(
	db: Db,
	ownerId: string,
	values: { name: string; templateId: string; workspaceId?: string },
): Promise<Board | undefined> {
	const builtin = findBuiltinTemplate(values.templateId);
	const contents = builtin
		? builtin.contents
		: await readContents(db, ownerId, { templateId: values.templateId });
	if (!contents) return undefined;
	return copyContents(db, ownerId, values, contents);
}

/**
 * Make template: a new Template owned by the User with a copy of the User's
 * Board's Columns, Cards, Labels and which Labels each Card carries, or
 * undefined when the Board is missing or not theirs. The name follows
 * `createTemplate`'s rules. Like any copy, later changes to either never
 * reach the other. A copy that would pass a limit (board/limits.ts) throws
 * and saves nothing.
 */
export async function makeTemplate(
	db: Db,
	ownerId: string,
	boardId: string,
	values: { name: string },
): Promise<Template | undefined> {
	const name = templateName(values.name);
	const contents = await readContents(db, ownerId, { boardId });
	if (!contents) return undefined;
	await checkRoomForCopy(db, ownerId, "templates", contents);
	const source = await findBoard(db, ownerId, boardId);
	if (!source) return undefined;
	const { workspaceId } = source;
	return writeTemplate(db, { name, ownerId, workspaceId }, contents);
}

/**
 * Copy to workspace: a new Template in the Workspace `workspaceId` with the
 * same name and a copy of the contents of the User's own Template, or
 * undefined when that is missing or not theirs. A Workspace that is missing
 * or not theirs throws "Not found", and a copy that would pass a limit
 * (board/limits.ts) throws; either way nothing is saved. Later changes to
 * either never reach the other.
 */
export async function copyTemplate(
	db: Db,
	ownerId: string,
	templateId: string,
	values: { workspaceId: string },
): Promise<Template | undefined> {
	const source = await findTemplate(db, ownerId, templateId);
	if (!source) return undefined;
	const { id: workspaceId } = await targetWorkspace(
		db,
		ownerId,
		values.workspaceId,
	);
	const contents = await readContents(db, ownerId, { templateId });
	if (!contents) return undefined;
	await checkRoomForCopy(db, ownerId, "templates", contents);
	const { name } = source;
	return writeTemplate(db, { name, ownerId, workspaceId }, contents);
}

/** A new Template with a copy of `contents`, all of it or none. */
async function writeTemplate(
	db: Db,
	values: { name: string; ownerId: string; workspaceId: string },
	contents: TemplateContents,
): Promise<Template | undefined> {
	const templateId = crypto.randomUUID();
	await writeCopy(
		db,
		db
			.insert(template)
			.values({ id: templateId, ...values })
			.getSQL(),
		{ templateId },
		contents,
	);
	return findTemplate(db, values.ownerId, templateId);
}

/**
 * What the User's Board or Template holds, in the shape `copyContents`
 * takes, or undefined when it is missing or not theirs. Each Card names its
 * Labels by their ids.
 */
export async function readContents(
	db: Db,
	ownerId: string,
	holder: Holder,
): Promise<TemplateContents | undefined> {
	if (!(await ownsHolder(db, ownerId, holder))) return undefined;
	const { columns, cards, labels } = await readView(db, ownerId, holder);
	return {
		labels: labels.map(({ id, name, color }) => ({ id, name, color })),
		columns: columns.map((column) => ({
			name: column.name,
			cards: cards
				.filter((c) => c.columnId === column.id)
				.map(({ title, description, labelIds }) => ({
					title,
					description,
					labelIds,
				})),
		})),
	};
}

/**
 * A new Board owned by the User with a copy of `contents`: its Columns and
 * their Cards in order, its Labels, and which Labels each Card carries,
 * each Label under a new id. The Board is independent of where the contents
 * came from. Like `createBoard`, it gets a Board key from its name, and its
 * Cards are numbered 1, 2, 3… Column by Column, top to bottom. The name
 * follows `createBoard`'s rules; a Card naming a Label that isn't in
 * `contents` throws, and so does a copy that would pass a limit
 * (board/limits.ts).
 */
export async function copyContents(
	db: Db,
	ownerId: string,
	values: { name: string; workspaceId?: string },
	contents: TemplateContents,
): Promise<Board> {
	const name = boardName(values.name);
	const { id: workspaceId } = await targetWorkspace(
		db,
		ownerId,
		values.workspaceId,
	);
	await checkRoomForCopy(db, ownerId, "boards", contents);
	const boardId = crypto.randomUUID();
	const lastCardNumber = contents.columns.reduce(
		(sum, column) => sum + column.cards.length,
		0,
	);
	await withNewBoardKey(db, ownerId, name, (key) =>
		writeCopy(
			db,
			db
				.insert(board)
				.values({
					id: boardId,
					name,
					ownerId,
					workspaceId,
					key,
					lastCardNumber,
				})
				.getSQL(),
			{ boardId },
			contents,
		),
	);
	const [created] = await db.select().from(board).where(eq(board.id, boardId));
	if (!created) throw new Error("Copying into a new Board returned no Board");
	return created;
}

/**
 * Writes `insertHolder`, the insert of a new Board or Template whose id is
 * `holder`'s, together with a copy of `contents` on it. On a Board the
 * Cards are numbered from 1 in order, so `insertHolder` must set the
 * Board's counter to their count (`copyContents` does). On a Template they
 * get no number.
 *
 * All of it is one SQL statement, so it is all written or none of it is,
 * on Neon over HTTP too, which has no transactions: the ids are made here,
 * so every row can be inserted at once.
 */
async function writeCopy(
	db: Db,
	insertHolder: SQL,
	holder: Holder,
	contents: TemplateContents,
): Promise<void> {
	const labelIds = new Map(
		contents.labels.map((source) => [source.id, crypto.randomUUID()]),
	);
	const labels = contents.labels.map((source) => ({
		...holder,
		id: labelIds.get(source.id) as string,
		name: source.name,
		color: source.color,
	}));

	const columns: Array<typeof boardColumn.$inferInsert> = [];
	const cards: Array<typeof card.$inferInsert> = [];
	const links: Array<typeof cardLabel.$inferInsert> = [];
	const boardId = "boardId" in holder ? holder.boardId : null;
	let cardNumber = 0;
	let columnPosition: string | null = null;
	for (const sourceColumn of contents.columns) {
		const columnId = crypto.randomUUID();
		columnPosition = keyBetween(columnPosition, null);
		columns.push({
			...holder,
			id: columnId,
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
				boardId,
				number: boardId ? ++cardNumber : null,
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

	// One statement: the Board or Template is the main insert, and the rest
	// go in data-modifying CTEs, which run whether or not anything reads
	// them. Foreign keys are checked at the end of the statement, so children
	// go in alongside their parents. Drizzle puts each insert in parentheses.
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
	await db.execute(
		ctes.length
			? sql`with ${sql.join(ctes, sql`, `)} ${insertHolder}`
			: insertHolder,
	);
}
