// Relative `.ts` import so Node can load this file directly, like the queries
// that use it.
import { PlannedError } from "../errors/planned-error.ts";

/**
 * The most a User can create, so one User can't fill the shared database:
 * Boards (archived ones included) and Templates per User, Columns and Labels
 * per Board or Template, and Cards per User across all of those. And the
 * comments a User can have on their Cards.
 * `limit-checks.ts` enforces them.
 */
export const LIMITS = {
	boards: 50,
	templates: 20,
	columns: 30,
	labels: 50,
	cards: 5000,
	comments: 5000,
} as const;

export type Limited = keyof typeof LIMITS;

/** What the User reads at each limit; also the message of the server's error. */
const MESSAGES: Record<Limited, string> = {
	boards: `You can have at most ${LIMITS.boards} boards, archived ones included.`,
	templates: `You can have at most ${LIMITS.templates} templates.`,
	columns: `A board or template can have at most ${LIMITS.columns} columns.`,
	labels: `A board or template can have at most ${LIMITS.labels} labels.`,
	cards: `You can have at most ${LIMITS.cards.toLocaleString("en")} cards across your boards and templates.`,
	comments: `You can have at most ${LIMITS.comments.toLocaleString("en")} comments across your cards.`,
};

/** The error of a create that would pass a limit. */
export function limitError(what: Limited): Error {
	return new PlannedError(MESSAGES[what]);
}

/**
 * What the User is told when a create failed: the limit it would have passed,
 * or `fallback`. Only an error's message survives the trip from a server
 * function, so that is what tells a limit from any other failure.
 */
export function failureText(error: unknown, fallback: string): string {
	const message = error instanceof Error ? error.message : undefined;
	return Object.values(MESSAGES).find((text) => text === message) ?? fallback;
}
