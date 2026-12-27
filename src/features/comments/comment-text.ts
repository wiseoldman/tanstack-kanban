// Relative `.ts` import, and apart from queries.ts: the browser uses this too.
import { CARD_DESCRIPTION_MAX_LENGTH } from "../cards/card-text.ts";

/** The longest a comment may be: as a description, whose box it is written in. */
export const COMMENT_MAX_LENGTH = CARD_DESCRIPTION_MAX_LENGTH;

/** Formats with nothing in them, like an empty item, at the start of a line. */
const EMPTY_FORMATS = /^(?:\s|>|[-+*](?=\s|$)|\d{1,9}[.)](?=\s|$)|<!---->)*/;

/** The line above or under a code block; above, with its language. */
const FENCE = /^(?:`{3,}[^`]*|~{3,}.*)$/;

/** Whether a comment's Markdown would show no text at all. */
export function isBlankComment(markdown: string): boolean {
	let inCode = false;
	return markdown.split("\n").every((line) => {
		const text = line.replace(EMPTY_FORMATS, "");
		if (FENCE.test(text)) {
			inCode = !inCode;
			return true;
		}
		// In code, "-" is text.
		return (inCode ? line.trim() : text) === "";
	});
}

/** A comment as it is saved: without blank lines around it. */
export const cleanComment = (markdown: string) =>
	markdown.replace(/^(?:[^\S\n]*\n)+/, "").trimEnd();
