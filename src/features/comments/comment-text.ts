// Relative `.ts` import, and apart from queries.ts: the browser uses this too.
import { CARD_DESCRIPTION_MAX_LENGTH } from "../cards/card-text.ts";

/** The longest a comment may be: as a description, whose box it is written in. */
export const COMMENT_MAX_LENGTH = CARD_DESCRIPTION_MAX_LENGTH;

/** A line of Markdown with formats but nothing in them, like an empty item. */
const EMPTY_LINE =
	/^(?:\s|>|[-+*](?=\s|$)|\d{1,9}[.)](?=\s|$)|<!---->)*(?:`{3,}|~{3,})?$/;

/** Whether a comment's Markdown would show no text at all. */
export const isBlankComment = (markdown: string) =>
	markdown.split("\n").every((line) => EMPTY_LINE.test(line));

/** A comment as it is saved: without blank lines around it. */
export const cleanComment = (markdown: string) =>
	markdown.replace(/^(?:[^\S\n]*\n)+/, "").trimEnd();
