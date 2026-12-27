import { sql } from "drizzle-orm";
import {
	bigint,
	index,
	pgTable,
	text,
	timestamp,
	uuid,
} from "drizzle-orm/pg-core";

// Relative `.ts` imports so Node can load this file directly (the seed script).
import { user } from "../auth/schema.ts";
import { card } from "../cards/schema.ts";

/**
 * What a User wrote on a Card on a Board (Comment, GLOSSARY.md). Deleting the
 * Card or the User deletes it.
 */
export const cardComment = pgTable(
	"card_comment",
	{
		/**
		 * From the same sequence as `card_activity.id`, so the ids of both
		 * tables together say in which order things happened, and one id is a
		 * place in the list of both (`listActivity`).
		 */
		id: bigint("id", { mode: "number" })
			.primaryKey()
			.default(sql`nextval('card_activity_id_seq')`),
		cardId: uuid("card_id")
			.notNull()
			.references(() => card.id, { onDelete: "cascade" }),
		/** Who wrote it. */
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		/** Markdown, by the rules of descriptions (ADR 0006). */
		body: text("body").notNull(),
		createdAt: timestamp("created_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
		updatedAt: timestamp("updated_at", { withTimezone: true })
			.notNull()
			.defaultNow()
			.$onUpdate(() => new Date()),
	},
	(t) => [
		index("card_comment_card_id_id_idx").on(t.cardId, t.id),
		index("card_comment_user_id_idx").on(t.userId),
	],
);
