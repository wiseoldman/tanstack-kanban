import { sql } from "drizzle-orm";
import {
	bigint,
	check,
	index,
	integer,
	pgTable,
	text,
	timestamp,
	unique,
	uuid,
} from "drizzle-orm/pg-core";

// Relative `.ts` imports so Node can load this file directly (the seed script).
import { user } from "../auth/schema.ts";
import { template } from "../templates/schema.ts";
import { workspace } from "../workspaces/schema.ts";

/** A named surface owned by one User that holds Columns, and their Cards (GLOSSARY.md). */
export const board = pgTable(
	"board",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		name: text("name").notNull(),
		/** The User who owns the Board. Deleting the User deletes their Boards. */
		ownerId: text("owner_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		/**
		 * The Workspace the Board is in. Deleting it deletes the Board. Null
		 * only for a Board written by code from before Workspaces (#360), which
		 * counts as in its owner's oldest one; #365 makes it required.
		 */
		workspaceId: uuid("workspace_id").references(() => workspace.id, {
			onDelete: "cascade",
		}),
		createdAt: timestamp("created_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
		/**
		 * Internal, never shown: the database numbers Boards in insert order, so
		 * Boards with the same `createdAt` still have a creation order. A number,
		 * not a bigint, so a Board still serialises from server functions.
		 */
		createdSeq: bigint("created_seq", { mode: "number" })
			.notNull()
			.generatedAlwaysAsIdentity(),
		updatedAt: timestamp("updated_at", { withTimezone: true })
			.notNull()
			.defaultNow()
			.$onUpdate(() => new Date()),
		/**
		 * When the User archived the Board, or null while it is active. An
		 * archived Board leaves the Active list on `/` but stays editable.
		 */
		archivedAt: timestamp("archived_at", { withTimezone: true }),
		/**
		 * The Board key (GLOSSARY.md), like `MAL`, from `boardKey` in
		 * board-key.ts when the Board is made; renaming keeps it. Unique among
		 * the owner's Boards.
		 */
		key: text("key").notNull(),
		/**
		 * The number the Board's last Card got: the next Card added takes one
		 * more, so numbers are never reused, even after a Card is deleted.
		 */
		lastCardNumber: integer("last_card_number").notNull().default(0),
	},
	(t) => [
		index("board_owner_id_idx").on(t.ownerId),
		index("board_workspace_id_idx").on(t.workspaceId),
		unique("board_owner_id_key_key").on(t.ownerId, t.key),
	],
);

export type Board = typeof board.$inferSelect;
export type NewBoard = typeof board.$inferInsert;

/**
 * An ordered stage on a Board or a Template (GLOSSARY.md): exactly one of
 * `boardId` and `templateId` is set. Called `board_column` in the database
 * because `column` is an SQL keyword. Deleting the Board or Template deletes
 * its Columns.
 */
export const boardColumn = pgTable(
	"board_column",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		boardId: uuid("board_id").references(() => board.id, {
			onDelete: "cascade",
		}),
		templateId: uuid("template_id").references(() => template.id, {
			onDelete: "cascade",
		}),
		name: text("name").notNull(),
		/**
		 * A fractional key from `keyBetween` (position.ts): the Board's Columns
		 * sort by it byte by byte, so a move rewrites only the moved Column.
		 * Unique per Board or Template, so two writes that pick the same key
		 * fail instead of leaving an order the database can't tell apart.
		 */
		position: text("position").notNull(),
		createdAt: timestamp("created_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
		updatedAt: timestamp("updated_at", { withTimezone: true })
			.notNull()
			.defaultNow()
			.$onUpdate(() => new Date()),
	},
	(t) => [
		unique("board_column_board_id_position_key").on(t.boardId, t.position),
		// What a Card's (column, board) foreign key points at, so a Card's
		// Board is always its Column's Board (cards/schema.ts).
		unique("board_column_id_board_id_key").on(t.id, t.boardId),
		unique("board_column_template_id_position_key").on(
			t.templateId,
			t.position,
		),
		check(
			"board_column_board_or_template_check",
			sql`num_nonnulls(${t.boardId}, ${t.templateId}) = 1`,
		),
	],
);

export type Column = typeof boardColumn.$inferSelect;
