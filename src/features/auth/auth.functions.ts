import { createMiddleware, createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";

import { getSessionUser } from "./auth";
import { getAuth } from "./server";

async function currentUser() {
	return getSessionUser(await getAuth(), new Headers(getRequestHeaders()));
}

/** The signed-in User, or null. The root route's guard calls it. */
export const getCurrentUser = createServerFn({ method: "GET" }).handler(
	currentUser,
);

/**
 * Put on every server function that reads or writes a User's data: route
 * guards only steer navigation, and a server function can be called directly.
 * Rejects with "Unauthorized" when signed out; adds `user` to the context.
 */
export const requireUser = createMiddleware({ type: "function" }).server(
	async ({ next }) => {
		const user = await currentUser();
		if (!user) throw new Error("Unauthorized");
		return next({ context: { user } });
	},
);
