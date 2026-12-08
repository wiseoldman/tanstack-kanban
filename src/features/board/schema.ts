import { bigint, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

/** A named workspace that holds Columns (GLOSSARY.md). Columns, Cards and an owner come later. */
export const board = pgTable("board", {
	id: uuid("id").primaryKey().defaultRandom(),
	name: text("name").notNull(),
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
});

export type Board = typeof board.$inferSelect;
export type NewBoard = typeof board.$inferInsert;
