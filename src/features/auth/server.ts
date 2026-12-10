import { getDb } from "#/db";

import { type Auth, createAuth } from "./auth";
import { outboxSender, resendSender } from "./sender";
import { authSettings } from "./settings";

// Kept on globalThis, like the database, so dev-server reloads reuse it.
// Rebuilt when the database or the auth settings change.
const cache = globalThis as {
	__kanbanAuth?: { db: unknown; settingsKey: string; auth: Auth };
};

/**
 * The app's Better Auth, built from `process.env` and `getDb()` on first use
 * in a request, never at build time (ADR 0003). Server-only.
 */
export async function getAuth(): Promise<Auth> {
	const settings = authSettings();
	const db = await getDb();
	const settingsKey = JSON.stringify(settings);
	const cached = cache.__kanbanAuth;
	if (cached?.db === db && cached.settingsKey === settingsKey) {
		return cached.auth;
	}
	const auth = createAuth({
		db,
		secret: settings.secret,
		baseURL: settings.baseURL,
		sender:
			settings.sender.kind === "resend"
				? resendSender(settings.sender)
				: outboxSender(),
		// e2e signs in many times a minute from one address; hosted keeps limits.
		rateLimit: !settings.outboxReadable,
		providers: settings.providers,
	});
	cache.__kanbanAuth = { db, settingsKey, auth };
	return auth;
}
