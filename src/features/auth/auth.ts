import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { magicLink } from "better-auth/plugins/magic-link";
import { tanstackStartCookies } from "better-auth/tanstack-start";

import type { Db } from "#/db";

import { MAGIC_LINK_TTL_SECONDS } from "./link-ttl";
import * as schema from "./schema";
import type { MagicLinkSender } from "./sender";
import type { BaseURLSettings } from "./settings";

export interface CreateAuthOptions {
	db: Db;
	secret: string;
	baseURL: BaseURLSettings;
	sender: MagicLinkSender;
	/** Better Auth's per-IP limits. Off where links go to the local outbox. */
	rateLimit?: boolean;
}

/**
 * Better Auth on our own Postgres (ADR 0004): magic links only for now, with
 * sessions in the `session` table. Takes everything as arguments so unit
 * tests can pass an in-memory PGlite and a local outbox.
 */
export function createAuth({
	db,
	secret,
	baseURL,
	sender,
	rateLimit = true,
}: CreateAuthOptions) {
	return betterAuth({
		secret,
		baseURL,
		rateLimit: { enabled: rateLimit },
		database: drizzleAdapter(db, { provider: "pg", schema }),
		databaseHooks: {
			user: {
				create: {
					// Magic links know only the email, so the display name starts
					// as the part before the @.
					before: async (user) => ({
						data: {
							...user,
							name: user.name || defaultDisplayName(user.email),
						},
					}),
				},
			},
		},
		plugins: [
			magicLink({
				expiresIn: MAGIC_LINK_TTL_SECONDS,
				sendMagicLink: ({ email, url }) => sender.send({ email, url }),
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

function defaultDisplayName(email: string): string {
	return email.slice(0, email.indexOf("@")) || email;
}
