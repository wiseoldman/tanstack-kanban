import { isNotFound, isRedirect } from "@tanstack/react-router";
import { createMiddleware } from "@tanstack/react-start";

import { DISPLAY_NAME_ERRORS } from "../settings/display-name";
import { PlannedError } from "./planned-error";

/** All the browser is told about a failure the app didn't plan for. */
const UNEXPECTED_MESSAGE = "Something went wrong. Try again.";

/**
 * Planned messages thrown as a plain `Error`, matched whole. New ones throw a
 * `PlannedError` instead of joining this list.
 */
const PLANNED_MESSAGES: ReadonlySet<string> = new Set([
	"Not found",
	"Unauthorized",
	"Unknown provider",
	...Object.values(DISPLAY_NAME_ERRORS),
]);

/** On every server function (src/start.ts): runs it through `hideUnexpected`. */
export const hideUnexpectedErrors = createMiddleware({
	type: "function",
}).server(({ next, serverFnMeta }) =>
	hideUnexpected(serverFnMeta.name, () => next()),
);

/**
 * Runs `call`, the server function `name`. Its result, planned errors and the
 * router's redirects and not-founds pass through. Any other failure, such as a
 * database error with its SQL and values, goes to the server log in full, and
 * the caller gets UNEXPECTED_MESSAGE alone.
 */
export async function hideUnexpected<T>(
	name: string,
	call: () => Promise<T>,
): Promise<T> {
	try {
		return await call();
	} catch (error) {
		if (isPlanned(error)) throw error;
		console.error(`Server function ${name} failed:`, error);
		// No `cause`: nothing of the original may leave the server.
		throw new Error(UNEXPECTED_MESSAGE);
	}
}

function isPlanned(error: unknown): boolean {
	return (
		error instanceof PlannedError ||
		(error instanceof Error && PLANNED_MESSAGES.has(error.message)) ||
		isRedirect(error) ||
		isNotFound(error)
	);
}
