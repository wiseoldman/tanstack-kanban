/** The changes to a Card that are recorded, as `card_activity.kind` has them. */
export const ACTIVITY_KINDS = [
	"title",
	"description",
	"column",
	"label-added",
	"label-removed",
	"due-date",
] as const;

export type ActivityKind = (typeof ACTIVITY_KINDS)[number];

/**
 * One line of a Card's activity. `from` and `to` are the title, Column name,
 * Label name or due date ("YYYY-MM-DD") before and after the change, as they
 * were then; null when there was none, and for a description.
 */
export interface ActivityLine {
	/** Unique among the Card's lines, and the same on every load. */
	id: string;
	kind: ActivityKind | "created";
	userName: string;
	from: string | null;
	to: string | null;
	at: Date;
}

/** Some of a Card's lines, newest first. */
export interface ActivityPage {
	lines: ActivityLine[];
	/** Where the next older lines start, or null when there are none. */
	older: number | null;
}
