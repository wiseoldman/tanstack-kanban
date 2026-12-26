// Kept apart from queries.ts so the browser can use it without pulling in
// database code.

/** The longest a display name may be, after trimming. */
export const DISPLAY_NAME_MAX_LENGTH = 50;

/** Why `name` can't be a display name, or null when it can. Trims first. */
export function displayNameError(name: string): string | null {
	const trimmed = name.trim();
	if (!trimmed) return "Display name is required";
	if (trimmed.length > DISPLAY_NAME_MAX_LENGTH) {
		return `Display name is at most ${DISPLAY_NAME_MAX_LENGTH} characters`;
	}
	return null;
}

/**
 * `name` made to follow the rules, for names nobody is there to correct (a
 * Google or GitHub profile's): trimmed and cut to DISPLAY_NAME_MAX_LENGTH.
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
