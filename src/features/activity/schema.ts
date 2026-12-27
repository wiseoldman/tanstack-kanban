import { sql } from "drizzle-orm";
import {
	bigint,
	check,
	index,
	pgTable,
	text,
	timestamp,
	uuid,
} from "drizzle-orm/pg-core";

// Relative `.ts` imports so Node can load this file directly (the seed script).
import { user } from "../auth/schema.ts";
import { card } from "../cards/schema.ts";
import { ACTIVITY_KINDS, type ActivityKind } from "./activity-line.ts";

/**
 * One change to a Card on a Board (Activity, GLOSSARY.md), written in the same
 * statement as the change (`recordActivity`). That a Card was created has no
 * row: its `created_at` says so. Deleting the Card or the User deletes it.
 */
export const cardActivity = pgTable(
	"card_activity",
	{
		/**
		 * Counts up as rows are added, so it orders lines that share a time. A
		 * number, not a bigint, so it still serialises from server functions.
		 */
		id: bigint("id", { mode: "number" })
			.primaryKey()
			.generatedAlwaysAsIdentity(),
		cardId: uuid("card_id")
			.notNull()
			.references(() => card.id, { onDelete: "cascade" }),
		/** Who made the change. */
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		/** One of ACTIVITY_KINDS (activity-line.ts). */
		kind: text("kind").$type<ActivityKind>().notNull(),
		/**
		 * The title, Column name, Label name or due date before and after the
		 * change: text, not ids, so a later rename or delete leaves it alone.
		 */
		from: text("from_value"),
		to: text("to_value"),
		createdAt: timestamp("created_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
	},
	(t) => [
		index("card_activity_card_id_id_idx").on(t.cardId, t.id),
		index("card_activity_user_id_idx").on(t.userId),
		check(
			"card_activity_kind_check",
			sql`${t.kind} in (${sql.raw(ACTIVITY_KINDS.map((k) => `'${k}'`).join(", "))})`,
		),
	],
);
