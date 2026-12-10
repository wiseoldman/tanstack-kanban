import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";

import { getDb } from "#/db";
import { requireUser } from "#/features/auth/auth.functions";
import { isProviderId } from "#/features/auth/providers";
import { getAuth } from "#/features/auth/server";

import {
	deleteUser,
	readSettings,
	renameUser,
	unlinkProvider,
} from "./queries";

// Each one runs on the server, signed in only, and touches only the
// signed-in User. Linking goes through Better Auth's own link-social flow
// in the browser (auth-client's linkSocial), since it leaves for the provider.

/** The User's display name, email and linked providers, for `/settings`. */
export const getSettings = createServerFn({ method: "GET" })
	.middleware([requireUser])
	.handler(async ({ context }) => {
		const settings = await readSettings(await getDb(), context.user.id);
		// Only if the User was deleted mid-request: they are signed out now.
		if (!settings) throw new Error("Unauthorized");
		return settings;
	});

/** Sets the display name, by the rules in display-name.ts. */
export const renameUserFn = createServerFn({ method: "POST" })
	.middleware([requireUser])
	.validator((input: { name: string }) => ({ name: String(input.name) }))
	.handler(async ({ context, data }) =>
		renameUser(await getDb(), context.user.id, data.name),
	);

/** Unlinks Google or GitHub. Always allowed: a magic link still signs in. */
export const unlinkProviderFn = createServerFn({ method: "POST" })
	.middleware([requireUser])
	.validator((input: { provider: string }) => {
		if (!isProviderId(input.provider)) throw new Error("Unknown provider");
		return { provider: input.provider };
	})
	.handler(async ({ context, data }) => {
		await unlinkProvider(await getDb(), context.user.id, data.provider);
	});

/**
 * Delete account: deletes the User and everything they own, sessions
 * included, then signs this browser out. Deleting first means a failed
 * delete leaves the User signed in to try again; Better Auth's sign-out
 * clears the session cookie on the response even once the session is gone.
 */
export const deleteUserFn = createServerFn({ method: "POST" })
	.middleware([requireUser])
	.handler(async ({ context }) => {
		await deleteUser(await getDb(), context.user.id);
		const auth = await getAuth();
		await auth.api.signOut({ headers: new Headers(getRequestHeaders()) });
	});
