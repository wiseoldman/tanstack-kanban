import {
	bigint,
	index,
	pgTable,
	text,
	timestamp,
	uuid,
} from "drizzle-orm/pg-core";

// Relative `.ts` import so Node can load this file directly (the seed script).
import { user } from "../auth/schema.ts";

/** A named surface owned by one User that holds Columns (GLOSSARY.md). Columns and Cards come later. */
export const board = pgTable(
	"board",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		name: text("name").notNull(),
		/**
		 * The User who owns the Board. Nullable while this is an expand
		 * migration (#110); a later contract migration makes it required.
		 */
		ownerId: text("owner_id").references(() => user.id, {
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
	},
	(t) => [index("board_owner_id_idx").on(t.ownerId)],
);

export type Board = typeof board.$inferSelect;
export type NewBoard = typeof board.$inferInsert;
