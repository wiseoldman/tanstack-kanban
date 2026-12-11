import { createMiddleware, createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";

import { getSessionUser } from "./auth";
import { PROVIDER_IDS, type ProviderId } from "./providers";
import { getAuth } from "./server";
import { authSettings } from "./settings";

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

/**
 * The providers the sign-in page offers buttons for, read at request time so
 * setting a provider's variables needs no rebuild.
 */
export const getSignInProviders = createServerFn({ method: "GET" }).handler(
	(): ProviderId[] => {
		const { providers } = authSettings();
		return PROVIDER_IDS.filter((id) => providers[id]);
	},
);

/**
 * Whether the sign-in page offers "Sign in as preview tester": only on a
 * preview deploy with PREVIEW_TESTER_EMAIL set (#158).
 */
export const getPreviewTesterOffered = createServerFn({
	method: "GET",
}).handler((): boolean => authSettings().previewTesterEmail !== null);
