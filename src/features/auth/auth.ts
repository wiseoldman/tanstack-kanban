import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { magicLink } from "better-auth/plugins/magic-link";
import { tanstackStartCookies } from "better-auth/tanstack-start";

import type { Db } from "#/db";

import { MAGIC_LINK_TTL_SECONDS } from "./link-ttl";
import { keepPreviewTesterLink } from "./preview-tester";
import * as schema from "./schema";
import type { MagicLinkSender } from "./sender";
import type { BaseURLSettings, ProviderSettings } from "./settings";

export interface CreateAuthOptions {
	db: Db;
	secret: string;
	baseURL: BaseURLSettings;
	sender: MagicLinkSender;
	/** Better Auth's per-IP limits. Off where links go to the local outbox. */
	rateLimit?: boolean;
	/** Google and GitHub, each only when configured. */
	providers?: ProviderSettings;
}

/**
 * Better Auth on our own Postgres (ADR 0004): magic links, plus Google and
 * GitHub where configured, with sessions in the `session` table. Takes
 * everything as arguments so unit tests can pass an in-memory PGlite and a
 * local outbox.
 */
export function createAuth({
	db,
	secret,
	baseURL,
	sender,
	rateLimit = true,
	providers = {},
}: CreateAuthOptions) {
	return betterAuth({
		secret,
		baseURL,
		rateLimit: { enabled: rateLimit },
		database: drizzleAdapter(db, { provider: "pg", schema }),
		socialProviders: providers,
		account: {
			// One verified email is one User, whichever way they sign in. Better
			// Auth links only when the provider says the email is verified and
			// the User's own is too (magic links verify it).
			accountLinking: { enabled: true },
			// Access and refresh tokens, with `secret`. Rows from before this
			// hold plain ones until the User next signs in with that provider.
			encryptOAuthTokens: true,
		},
		databaseHooks: {
			account: {
				create: { before: dropIdToken },
				update: { before: dropIdToken },
			},
			user: {
				create: {
					// Google and GitHub bring a display name from the profile. Magic
					// links know only the email, so theirs starts as the part
					// before the @.
					before: async (user) => {
						// Magic links create Users with a verified email. A provider
						// that hasn't verified its email must not create one: the
						// address's real owner would later sign in by link to a User
						// that a stranger's provider account is linked to.
						if (!user.emailVerified) return false;
						return {
							data: {
								...user,
								name: user.name || defaultDisplayName(user.email),
							},
						};
					},
				},
			},
		},
		plugins: [
			magicLink({
				expiresIn: MAGIC_LINK_TTL_SECONDS,
				// The database keeps only a hash, so reading it signs nobody in.
				storeToken: "hashed",
				sendMagicLink: async ({ email, url }) => {
					// The preview tester's one-click sign-in takes its link back
					// instead of emailing it (#158).
					if (keepPreviewTesterLink(email, url)) return;
					await sender.send({ email, url });
				},
			}),
			// Must stay last: it copies Better Auth's cookies onto TanStack
			// Start's response when auth.api is called from server code.
			tanstackStartCookies(),
		],
	});
}

export type Auth = ReturnType<typeof createAuth>;

/** The signed-in User, as the app sees them. */
export interface SessionUser {
	id: string;
	email: string;
	name: string;
}

/** The User whose session cookie is in `headers`, or null. */
export async function getSessionUser(
	auth: Auth,
	headers: Headers,
): Promise<SessionUser | null> {
	const session = await auth.api.getSession({ headers });
	if (!session) return null;
	const { id, email, name } = session.user;
	return { id, email, name };
}

/**
 * `encryptOAuthTokens` leaves the id token plain, and nothing here reads it
 * after sign-in, so it is never stored.
 */
async function dropIdToken() {
	return { data: { idToken: null } };
}

function defaultDisplayName(email: string): string {
	return email.slice(0, email.indexOf("@")) || email;
}
