// Kept apart from queries.ts so the browser can use it without pulling in
// database code.

import { hasNullCharacter } from "../errors/null-character";

/** The longest a display name may be, after trimming. */
export const DISPLAY_NAME_MAX_LENGTH = 50;

/** Every message `displayNameError` gives. The User sees them as they are. */
export const DISPLAY_NAME_ERRORS = {
	blank: "Display name is required",
	tooLong: `Display name is at most ${DISPLAY_NAME_MAX_LENGTH} characters`,
	nullCharacter: "Display name can't contain a null character",
};

/** Why `name` can't be a display name, or null when it can. Trims first. */
export function displayNameError(name: string): string | null {
	const trimmed = name.trim();
	if (!trimmed) return DISPLAY_NAME_ERRORS.blank;
	if (trimmed.length > DISPLAY_NAME_MAX_LENGTH) {
		return DISPLAY_NAME_ERRORS.tooLong;
	}
	if (hasNullCharacter(trimmed)) return DISPLAY_NAME_ERRORS.nullCharacter;
	return null;
}

/**
 * `name` made to follow the rules, for a new User's name, which nobody is
 * there to correct: trimmed and cut to DISPLAY_NAME_MAX_LENGTH.
 * Empty when `name` is blank, so the caller picks another.
 */
export function fitDisplayName(name: string): string {
	return (
		name
			.trim()
			.slice(0, DISPLAY_NAME_MAX_LENGTH)
			// Half an emoji, left when the cut falls inside one.
			.replace(/[\uD800-\uDBFF]$/, "")
			.trim()
	);
}
