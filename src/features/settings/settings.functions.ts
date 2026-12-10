import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";

import { getDb } from "#/db";
import { requireUser } from "#/features/auth/auth.functions";
import { isProviderId } from "#/features/auth/providers";
import { getAuth } from "#/features/auth/server";

import {
	deleteAccount,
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
		if (!settings) throw new Error("Unauthorized");
		return settings;
	});

/** Sets the display name: trimmed, not blank, at most 50 characters. */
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
 * Deletes the User and everything they own, and signs this browser out.
 * Signing out first lets Better Auth clear the session cookie on the
 * response; the delete then removes every other session with the rest.
 */
export const deleteAccountFn = createServerFn({ method: "POST" })
	.middleware([requireUser])
	.handler(async ({ context }) => {
		const auth = await getAuth();
		await auth.api.signOut({ headers: new Headers(getRequestHeaders()) });
		await deleteAccount(await getDb(), context.user.id);
	});
