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

/**
 * A named space owned by one User that holds Boards and Templates
 * (GLOSSARY.md). Deleting it deletes them; deleting the User deletes it.
 */
export const workspace = pgTable(
	"workspace",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		name: text("name").notNull(),
		ownerId: text("owner_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		createdAt: timestamp("created_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
		/** Internal, like `board.created_seq`: breaks ties in `createdAt`. */
		createdSeq: bigint("created_seq", { mode: "number" })
			.notNull()
			.generatedAlwaysAsIdentity(),
		updatedAt: timestamp("updated_at", { withTimezone: true })
			.notNull()
			.defaultNow()
			.$onUpdate(() => new Date()),
	},
	(t) => [index("workspace_owner_id_idx").on(t.ownerId)],
);

export type Workspace = typeof workspace.$inferSelect;
