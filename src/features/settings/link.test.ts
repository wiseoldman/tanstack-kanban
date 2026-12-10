// @vitest-environment node

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { type Db, openMemoryDb } from "#/db";
import { type Auth, createAuth, getSessionUser } from "#/features/auth/auth";
import { latestLinkFor, type OutboxEntry } from "#/features/auth/outbox";
import type { ProviderId } from "#/features/auth/providers";
import { outboxSender } from "#/features/auth/sender";

import { readSettings, unlinkProvider } from "./queries";

// Link on the Settings page runs Better Auth's link-social flow. Here its
// browser steps go through auth.handler, and a stubbed fetch answers for
// Google's and GitHub's token and profile endpoints, so neither is called.

const BASE_URL = "http://localhost:3000";

const json = (body: unknown) =>
	new Response(JSON.stringify(body), {
		headers: { "content-type": "application/json" },
	});

/** An unsigned id token: Better Auth only decodes the one from the token endpoint. */
function idToken(claims: Record<string, unknown>): string {
	const part = (value: unknown) =>
		Buffer.from(JSON.stringify(value)).toString("base64url");
	return `${part({ alg: "RS256", typ: "JWT" })}.${part(claims)}.sig`;
}

/** Google and GitHub, both answering with a verified `email`. */
function fakeProviders(email: string) {
	return vi.fn(async (input: RequestInfo | URL) => {
		const url = new URL(input instanceof Request ? input.url : input);
		switch (`${url.host}${url.pathname}`) {
			case "oauth2.googleapis.com/token":
				return json({
					access_token: "google-access",
					token_type: "Bearer",
					expires_in: 3600,
					id_token: idToken({
						iss: "https://accounts.google.com",
						sub: `google-${email}`,
						email,
						email_verified: true,
						name: "From Google",
					}),
				});
			case "github.com/login/oauth/access_token":
				return json({ access_token: "github-access", token_type: "bearer" });
			case "api.github.com/user":
				return json({ id: 4242, login: "octocat", name: null, email: null });
			case "api.github.com/user/emails":
				return json([{ email, primary: true, verified: true }]);
			default:
				throw new Error(`unexpected fetch to ${url}`);
		}
	});
}

describe("Linking a provider from Settings", () => {
	let db: Db;
	let sent: OutboxEntry[];
	let auth: Auth;

	beforeEach(async () => {
		db = await openMemoryDb();
		sent = [];
		auth = createAuth({
			db,
			secret: "test-secret-0123456789abcdefghijklmnop",
			baseURL: BASE_URL,
			sender: outboxSender(sent),
			rateLimit: false,
			providers: {
				google: { clientId: "google-id", clientSecret: "google-secret" },
				github: { clientId: "github-id", clientSecret: "github-secret" },
			},
		});
		vi.spyOn(console, "log").mockImplementation(() => {});
	});

	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	const cookiesOf = (response: Response) =>
		response.headers
			.getSetCookie()
			.map((c) => c.split(";")[0])
			.join("; ");

	/** Signs in by magic link: the session cookie and the User's id. */
	async function signInWithLink(email: string) {
		await auth.api.signInMagicLink({
			body: { email, callbackURL: "/", errorCallbackURL: "/sign-in" },
			headers: new Headers(),
		});
		const entry = latestLinkFor(email, sent);
		if (!entry) throw new Error(`no link sent to ${email}`);
		const cookie = cookiesOf(await auth.handler(new Request(entry.url)));
		const user = await getSessionUser(auth, new Headers({ cookie }));
		if (!user) throw new Error("not signed in");
		return { cookie, userId: user.id };
	}

	/**
	 * Clicks Link for `provider` while signed in with `cookie`, and comes back
	 * from the provider signed in there as `providerEmail`. Where it lands.
	 */
	async function link(
		provider: ProviderId,
		cookie: string,
		providerEmail: string,
	) {
		const start = await auth.handler(
			new Request(`${BASE_URL}/api/auth/link-social`, {
				method: "POST",
				headers: { "content-type": "application/json", cookie },
				body: JSON.stringify({
					provider,
					callbackURL: "/settings",
					errorCallbackURL: "/settings",
				}),
			}),
		);
		const { url } = (await start.json()) as { url: string };
		const state = new URL(url).searchParams.get("state") ?? "";
		vi.stubGlobal("fetch", fakeProviders(providerEmail));
		const back = await auth.handler(
			new Request(
				`${BASE_URL}/api/auth/callback/${provider}?code=the-code&state=${encodeURIComponent(state)}`,
				{ headers: { cookie: [cookie, cookiesOf(start)].join("; ") } },
			),
		);
		vi.unstubAllGlobals();
		return back.headers.get("location");
	}

	it("links Google and GitHub to a User who signed in by link", async () => {
		const { cookie, userId } = await signInWithLink("ada@example.com");

		expect(await link("google", cookie, "ada@example.com")).toBe("/settings");
		expect(await link("github", cookie, "ada@example.com")).toBe("/settings");

		expect((await readSettings(db, userId))?.providers).toEqual([
			"google",
			"github",
		]);
		// Linking keeps the display name the User already has.
		expect((await readSettings(db, userId))?.name).toBe("ada");
	});

	it("links again after an unlink", async () => {
		const { cookie, userId } = await signInWithLink("grace@example.com");
		await link("github", cookie, "grace@example.com");

		await unlinkProvider(db, userId, "github");
		expect((await readSettings(db, userId))?.providers).toEqual([]);

		await link("github", cookie, "grace@example.com");
		expect((await readSettings(db, userId))?.providers).toEqual(["github"]);
	});

	it("refuses a provider account with another email", async () => {
		const { cookie, userId } = await signInWithLink("alan@example.com");

		const location = await link("google", cookie, "someone@example.com");

		expect(location).toMatch(/^\/settings\?error=/);
		expect((await readSettings(db, userId))?.providers).toEqual([]);
	});
});
