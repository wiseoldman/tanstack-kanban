import { pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

/** A named workspace that holds Columns (GLOSSARY.md). Columns, Cards and an owner come later. */
export const board = pgTable("board", {
	id: uuid("id").primaryKey().defaultRandom(),
	name: text("name").notNull(),
	createdAt: timestamp("created_at", { withTimezone: true })
		.notNull()
		.defaultNow(),
	updatedAt: timestamp("updated_at", { withTimezone: true })
		.notNull()
		.defaultNow()
		.$onUpdate(() => new Date()),
});

export type Board = typeof board.$inferSelect;
export type NewBoard = typeof board.$inferInsert;
