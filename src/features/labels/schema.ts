import { sql } from "drizzle-orm";
import {
	check,
	index,
	pgTable,
	primaryKey,
	text,
	timestamp,
	uniqueIndex,
	uuid,
} from "drizzle-orm/pg-core";

// Relative `.ts` imports so Node can load this file directly (the seed script).
import { board } from "../board/schema.ts";
import { card } from "../cards/schema.ts";
import { template } from "../templates/schema.ts";
import { LABEL_COLORS, type LabelColor } from "./label-text.ts";

/**
 * A named, coloured tag that belongs to one Board or one Template and marks
 * Cards on it (GLOSSARY.md): exactly one of `boardId` and `templateId` is
 * set. Deleting the Board or Template deletes its Labels. Names are unique
 * on a Board or Template, whatever their case.
 */
export const label = pgTable(
	"label",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		boardId: uuid("board_id").references(() => board.id, {
			onDelete: "cascade",
		}),
		templateId: uuid("template_id").references(() => template.id, {
			onDelete: "cascade",
		}),
		name: text("name").notNull(),
		/** One of LABEL_COLORS (label-text.ts), stored by name. */
		color: text("color").$type<LabelColor>().notNull(),
		createdAt: timestamp("created_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
		updatedAt: timestamp("updated_at", { withTimezone: true })
			.notNull()
			.defaultNow()
			.$onUpdate(() => new Date()),
	},
	(t) => [
		uniqueIndex("label_board_id_name_key").on(t.boardId, sql`lower(${t.name})`),
		uniqueIndex("label_template_id_name_key").on(
			t.templateId,
			sql`lower(${t.name})`,
		),
		check(
			"label_board_or_template_check",
			sql`num_nonnulls(${t.boardId}, ${t.templateId}) = 1`,
		),
		check(
			"label_color_check",
			sql`${t.color} in (${sql.raw(LABEL_COLORS.map((c) => `'${c}'`).join(", "))})`,
		),
	],
);

export type Label = typeof label.$inferSelect;

/**
 * Which Labels each Card carries. Deleting the Card or the Label removes the
 * row; the queries make sure a Card only carries its own Board's or Template's
 * Labels.
 */
export const cardLabel = pgTable(
	"card_label",
	{
		cardId: uuid("card_id")
			.notNull()
			.references(() => card.id, { onDelete: "cascade" }),
		labelId: uuid("label_id")
			.notNull()
			.references(() => label.id, { onDelete: "cascade" }),
	},
	(t) => [
		primaryKey({ columns: [t.cardId, t.labelId] }),
		index("card_label_label_id_idx").on(t.labelId),
	],
);
