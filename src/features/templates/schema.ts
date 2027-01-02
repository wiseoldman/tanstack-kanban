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
import { workspace } from "../workspaces/schema.ts";

/**
 * A User's own Template (GLOSSARY.md): a name, an owner and a Workspace,
 * deleted with either. Its Columns,
 * their Cards and its Labels point at it the way a Board's point at the
 * Board. Deleting the User deletes their Templates, and deleting a Template
 * deletes its contents, never Boards made from it.
 */
export const template = pgTable(
	"template",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		name: text("name").notNull(),
		ownerId: text("owner_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		/** Like `board.workspace_id`. */
		workspaceId: uuid("workspace_id")
			.notNull()
			.references(() => workspace.id, { onDelete: "cascade" }),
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
	(t) => [
		index("template_owner_id_idx").on(t.ownerId),
		index("template_workspace_id_idx").on(t.workspaceId),
	],
);

export type Template = typeof template.$inferSelect;
