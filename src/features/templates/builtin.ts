// Relative `.ts` import so Node can load this file directly, like the
// queries that use it.
import type { LabelColor } from "../labels/label-text.ts";

/**
 * What a Template holds, and what a new Board made from it gets a copy of:
 * Labels, and Columns in order, each with its Cards in order. A Card names
 * the Labels it carries by their `id` here, which only has to be unique
 * within these contents: the copy gives each Label a new id.
 */
export interface TemplateContents {
	labels: ReadonlyArray<{ id: string; name: string; color: LabelColor }>;
	columns: ReadonlyArray<{
		name: string;
		cards: ReadonlyArray<{
			title: string;
			description?: string;
			labelIds?: ReadonlyArray<string>;
		}>;
	}>;
}

/** A Template defined in code, the same for every User, that can't be edited. */
export interface BuiltinTemplate {
	/** Stable: it is in URLs and sent by the New dialog. */
	id: string;
	name: string;
	contents: TemplateContents;
}

/** The built-in Templates, in the order pickers and lists show them. */
export const BUILTIN_TEMPLATES: ReadonlyArray<BuiltinTemplate> = [
	{
		id: "basic",
		name: "Basic",
		contents: {
			labels: [],
			columns: [
				{ name: "To do", cards: [] },
				{ name: "In progress", cards: [] },
				{ name: "Done", cards: [] },
			],
		},
	},
	{
		id: "software-development",
		name: "Software Development",
		contents: {
			labels: [
				{ id: "bug", name: "Bug", color: "red" },
				{ id: "feature", name: "Feature", color: "blue" },
				{ id: "chore", name: "Chore", color: "teal" },
			],
			columns: [
				{ name: "Backlog", cards: [] },
				{ name: "To Do", cards: [] },
				{ name: "In Progress", cards: [] },
				{ name: "Code Review", cards: [] },
				{ name: "Done", cards: [] },
			],
		},
	},
];

/** The built-in Template with this id, or undefined. */
export function findBuiltinTemplate(id: string): BuiltinTemplate | undefined {
	return BUILTIN_TEMPLATES.find((template) => template.id === id);
}

/** The built-in Templates as the New dialog offers them. */
export const templateChoices = BUILTIN_TEMPLATES.map((template) => ({
	id: template.id,
	name: template.name,
	summary: describeContents(template.contents),
}));

/** "5 columns · 3 labels", for lists and pickers. */
export function describeContents(contents: TemplateContents): string {
	return describeCounts(contents.columns.length, contents.labels.length);
}

/** "5 columns · 3 labels" for a Template with that many of each. */
export function describeCounts(columns: number, labels: number): string {
	const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
	return [
		count(columns, "column"),
		labels ? count(labels, "label") : "no labels",
	].join(" · ");
}

/**
 * What the New dialog offers: the built-in Templates, then the User's own
 * (`own`, newest first).
 */
export function allTemplateChoices(
	own: ReadonlyArray<{
		id: string;
		name: string;
		columnCount: number;
		labelCount: number;
	}>,
) {
	return [
		...templateChoices,
		...own.map((template) => ({
			id: template.id,
			name: template.name,
			summary: describeCounts(template.columnCount, template.labelCount),
		})),
	];
}
