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

/** What a Card's list can show: its comments, its activity, or both. */
export const ACTIVITY_SHOWS = ["all", "activity", "comments"] as const;

export type ActivityShow = (typeof ACTIVITY_SHOWS)[number];

/**
 * One line of a Card's activity, or a comment on it, whose Markdown is `to`.
 * Of a change, `from` and `to` are the title, Column name,
 * Label name or due date ("YYYY-MM-DD") before and after the change, as they
 * were then; null when there was none, and for a description.
 */
export interface ActivityLine {
	/**
	 * Unique among the Card's lines and comments, and the same on every load. Of
	 * a comment, its own id.
	 */
	id: string;
	kind: ActivityKind | "comment" | "created";
	userName: string;
	from: string | null;
	to: string | null;
	at: Date;
	/** A comment whose text was changed after it was posted. */
	edited: boolean;
}

/** Some of a Card's lines, newest first. */
export interface ActivityPage {
	lines: ActivityLine[];
	/** Where the next older lines start, or null when there are none. */
	older: number | null;
}
