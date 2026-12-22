import { sql } from "drizzle-orm";
import {
	check,
	foreignKey,
	integer,
	pgTable,
	text,
	timestamp,
	unique,
	uuid,
} from "drizzle-orm/pg-core";

// Relative `.ts` import so Node can load this file directly (the seed script).
import { boardColumn } from "../board/schema.ts";

/**
 * A single piece of work, in exactly one Column at a position (GLOSSARY.md).
 * Deleting the Column, or its Board, deletes its Cards.
 */
export const card = pgTable(
	"card",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		columnId: uuid("column_id")
			.notNull()
			.references(() => boardColumn.id, { onDelete: "cascade" }),
		title: text("title").notNull(),
		/** Plain text; "" when there is none. */
		description: text("description").notNull().default(""),
		/**
		 * A fractional key from `keyBetween` (board/position.ts): the Column's
		 * Cards sort by it byte by byte, so a move rewrites only the moved Card.
		 * Unique per Column, so two writes that pick the same key fail instead
		 * of leaving an order the database can't tell apart.
		 */
		position: text("position").notNull(),
		/**
		 * The Board the Card's Column is on, or null on a Template. The
		 * foreign key below keeps it equal to the Column's Board, and with it
		 * `number` is unique per Board.
		 */
		boardId: uuid("board_id"),
		/**
		 * The Card's number on its Board (the N of its Card identifier,
		 * `KEY-N`), from the Board's `lastCardNumber`. Set exactly when
		 * `boardId` is, so null only on a Template.
		 */
		number: integer("number"),
		/**
		 * The Due date: one moment in time, or null without one. The browser
		 * shows it in its own time zone. Always null on a Template, which
		 * `addCard` and `updateCard` see to.
		 */
		dueAt: timestamp("due_at", { withTimezone: true }),
		createdAt: timestamp("created_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
		updatedAt: timestamp("updated_at", { withTimezone: true })
			.notNull()
			.defaultNow()
			.$onUpdate(() => new Date()),
	},
	(t) => [
		unique("card_column_id_position_key").on(t.columnId, t.position),
		unique("card_board_id_number_key").on(t.boardId, t.number),
		foreignKey({
			name: "card_column_id_board_id_fk",
			columns: [t.columnId, t.boardId],
			foreignColumns: [boardColumn.id, boardColumn.boardId],
		}).onDelete("cascade"),
		check(
			"card_board_id_number_check",
			sql`(${t.boardId} IS NULL) = (${t.number} IS NULL)`,
		),
	],
);

export type Card = typeof card.$inferSelect;

/**
 * What an edit of a Card may change: any of its title, its description and
 * its due date (null clears it).
 */
export type CardChanges = Partial<
	Pick<Card, "title" | "description" | "dueAt">
>;

/**
 * A Card to be added, from the New card dialog: its Column, title,
 * description, the ids of its Labels and its due date if it has one, saved
 * together or not at all.
 */
export interface NewCard {
	columnId: string;
	title: string;
	description: string;
	labelIds: string[];
	dueAt?: Date | null;
}
