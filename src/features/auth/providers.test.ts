// @vitest-environment node

import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { type Db, openMemoryDb } from "#/db";
import { workspace } from "#/features/workspaces/schema";

import { type Auth, createAuth, getSessionUser } from "./auth";
import { latestLinkFor, type OutboxEntry } from "./outbox";
import type { ProviderId } from "./providers";
import { account } from "./schema";
import { outboxSender } from "./sender";

// Google and GitHub sign-in (ADR 0004) without calling either: the browser
// steps run through auth.handler, and fetch answers in place of the
// providers' token and profile endpoints.

const BASE_URL = "http://localhost:3000";

interface Profile {
	email: string;
	name?: string;
	/** GitHub only: the login, used when the profile has no name. */
	login?: string;
	/** The profile image's address. */
	picture?: string;
	emailVerified?: boolean;
}

/** An unsigned id token: Better Auth only decodes the one from the token endpoint. */
function idToken(claims: Record<string, unknown>): string {
	const part = (value: unknown) =>
		Buffer.from(JSON.stringify(value)).toString("base64url");
	return `${part({ alg: "RS256", typ: "JWT" })}.${part(claims)}.sig`;
}

/** Stands in for Google's and GitHub's endpoints, signing in as `profile`. */
function fakeProviders(profile: Profile) {
	const verified = profile.emailVerified ?? true;
	const json = (body: unknown) =>
		new Response(JSON.stringify(body), {
			headers: { "content-type": "application/json" },
		});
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
						sub: `google-${profile.email}`,
						email: profile.email,
						email_verified: verified,
						name: profile.name,
						picture: profile.picture,
					}),
				});
			case "github.com/login/oauth/access_token":
				return json({ access_token: "github-access", token_type: "bearer" });
			case "api.github.com/user":
				return json({
					id: 4242,
					login: profile.login ?? "octocat",
					name: profile.name ?? null,
					email: null,
					avatar_url: profile.picture ?? null,
				});
			case "api.github.com/user/emails":
				return json([{ email: profile.email, primary: true, verified }]);
			default:
				throw new Error(`unexpected fetch to ${url}`);
		}
	});
}

describe("auth (Google and GitHub)", () => {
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

	/** Clicks "Continue with …": where the browser is sent, and its cookies. */
	async function startSignIn(provider: ProviderId, callbackURL = "/") {
		const response = await auth.handler(
			new Request(`${BASE_URL}/api/auth/sign-in/social`, {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({
					provider,
					callbackURL,
					errorCallbackURL: "/sign-in",
				}),
			}),
		);
		const { url } = (await response.json()) as { url: string };
		return { url: new URL(url), cookie: cookiesOf(response) };
	}

	/** Signs in through `provider` as `profile`: where it lands, and the cookie. */
	async function signInWith(
		provider: ProviderId,
		profile: Profile,
		callbackURL = "/",
	) {
		const start = await startSignIn(provider, callbackURL);
		vi.stubGlobal("fetch", fakeProviders(profile));
		const state = start.url.searchParams.get("state") ?? "";
		const response = await auth.handler(
			new Request(
				`${BASE_URL}/api/auth/callback/${provider}?code=the-code&state=${encodeURIComponent(state)}`,
				{ headers: { cookie: start.cookie } },
			),
		);
		vi.unstubAllGlobals();
		return {
			location: response.headers.get("location"),
			cookie: cookiesOf(response),
		};
	}

	async function signInWithLink(email: string) {
		await auth.api.signInMagicLink({
			body: { email, callbackURL: "/", errorCallbackURL: "/sign-in" },
			headers: new Headers(),
		});
		const entry = latestLinkFor(email, sent);
		if (!entry) throw new Error(`no link sent to ${email}`);
		return cookiesOf(await auth.handler(new Request(entry.url)));
	}

	const userFor = (cookie: string) =>
		getSessionUser(auth, new Headers({ cookie }));

	it("sends the browser to Google with this app's client id and callback", async () => {
		const { url } = await startSignIn("google");

		expect(url.origin + url.pathname).toBe(
			"https://accounts.google.com/o/oauth2/v2/auth",
		);
		expect(url.searchParams.get("client_id")).toBe("google-id");
		expect(url.searchParams.get("redirect_uri")).toBe(
			`${BASE_URL}/api/auth/callback/google`,
		);
	});

	it("sends the browser to GitHub with this app's client id and callback", async () => {
		const { url } = await startSignIn("github");

		expect(url.origin + url.pathname).toBe(
			"https://github.com/login/oauth/authorize",
		);
		expect(url.searchParams.get("client_id")).toBe("github-id");
		expect(url.searchParams.get("redirect_uri")).toBe(
			`${BASE_URL}/api/auth/callback/github`,
		);
	});

	it("creates a new User named from the Google profile", async () => {
		const { location, cookie } = await signInWith(
			"google",
			{ email: "ada@example.com", name: "Ada Lovelace" },
			"/settings",
		);

		expect(location).toBe("/settings");
		expect(await userFor(cookie)).toEqual({
			id: expect.any(String),
			email: "ada@example.com",
			name: "Ada Lovelace",
		});
	});

	it.each(["google", "github"] as const)(
		"gives a new User from %s a Personal Workspace",
		async (provider) => {
			const { cookie } = await signInWith(provider, {
				email: "ada@example.com",
				login: "ada",
			});

			expect(await db.select().from(workspace)).toMatchObject([
				{ name: "Personal", ownerId: (await userFor(cookie))?.id },
			]);
		},
	);

	it("names a GitHub User after their login when the profile has no name", async () => {
		const { cookie } = await signInWith("github", {
			email: "grace@example.com",
			login: "gracehopper",
		});

		expect((await userFor(cookie))?.name).toBe("gracehopper");
	});

	it("names a Google User after their email when the profile has no name", async () => {
		const { cookie } = await signInWith("google", { email: "ada@example.com" });

		expect((await userFor(cookie))?.name).toBe("ada");
	});

	it.each(["google", "github"] as const)(
		"cuts a long name from the %s profile to 50 characters",
		async (provider) => {
			const { cookie } = await signInWith(provider, {
				email: "ada@example.com",
				name: "a".repeat(60),
			});

			expect((await userFor(cookie))?.name).toBe("a".repeat(50));
		},
	);

	it.each([
		[
			"google",
			"keeps",
			"https://example.com/a.png",
			"https://example.com/a.png",
		],
		["google", "drops", "http://example.com/a.png", null],
		[
			"github",
			"keeps",
			"https://example.com/a.png",
			"https://example.com/a.png",
		],
		["github", "drops", "javascript:alert(1)", null],
	] as const)(
		"on a %s sign-up %s the profile image %s",
		async (provider, _, picture, saved) => {
			const { cookie } = await signInWith(provider, {
				email: "ada@example.com",
				name: "Ada Lovelace",
				picture,
			});

			const session = await auth.api.getSession({
				headers: new Headers({ cookie }),
			});
			expect(session?.user.image).toBe(saved);
		},
	);

	it("links a magic link and Google with the same email to one User", async () => {
		const byLink = await userFor(await signInWithLink("alan@example.com"));

		const { cookie } = await signInWith("google", {
			email: "alan@example.com",
			name: "Alan Turing",
		});
		const byGoogle = await userFor(cookie);

		expect(byGoogle?.id).toBe(byLink?.id);
		// Linking keeps the display name the User already has.
		expect(byGoogle?.name).toBe("alan");
	});

	it("links GitHub, Google and a later magic link to the User GitHub created", async () => {
		const { cookie: first } = await signInWith("github", {
			email: "edsger@example.com",
			name: "Edsger Dijkstra",
		});
		const { cookie: second } = await signInWith("google", {
			email: "edsger@example.com",
			name: "E. W. Dijkstra",
		});
		const third = await signInWithLink("edsger@example.com");

		const ids = await Promise.all(
			[first, second, third].map(async (c) => (await userFor(c))?.id),
		);
		expect(new Set(ids).size).toBe(1);
		expect((await userFor(third))?.name).toBe("Edsger Dijkstra");
	});

	it.each(["google", "github"] as const)(
		"keeps %s's tokens out of the database",
		async (provider) => {
			const { cookie } = await signInWith(provider, {
				email: "katherine@example.com",
			});

			const [stored] = await db.select().from(account);
			expect(stored?.accessToken).toBeTruthy();
			expect(stored?.accessToken).not.toContain(`${provider}-access`);
			// Better Auth never encrypts the id token, so none is kept.
			expect(stored?.idToken).toBeNull();
			// The app's secret opens it again.
			const opened = await auth.api.getAccessToken({
				body: { accountId: stored?.id ?? "" },
				headers: new Headers({ cookie }),
			});
			expect(opened.accessToken).toBe(`${provider}-access`);
		},
	);

	it("signs in a User linked before tokens were encrypted, and replaces theirs", async () => {
		const profile = { email: "dorothy@example.com", name: "Dorothy Vaughan" };
		const before = await userFor((await signInWith("google", profile)).cookie);
		await db
			.update(account)
			.set({ accessToken: "google-access", idToken: "plain-id-token" });

		const { cookie } = await signInWith("google", profile);

		expect((await userFor(cookie))?.id).toBe(before?.id);
		const stored = await db.select().from(account);
		expect(stored).toHaveLength(1);
		expect(JSON.stringify(stored)).not.toMatch(/google-access|plain-id-token/);
		expect(stored[0]?.idToken).toBeNull();
	});

	it("refuses to link an email the provider hasn't verified", async () => {
		const byLink = await userFor(await signInWithLink("barbara@example.com"));

		const { location, cookie } = await signInWith("github", {
			email: "barbara@example.com",
			emailVerified: false,
		});

		expect(location).toMatch(/\/sign-in\?error=account_not_linked/);
		expect(cookie).not.toContain("session_token");
		expect(byLink).not.toBeNull();
	});

	it("creates no User from an email the provider hasn't verified", async () => {
		const { location, cookie } = await signInWith("github", {
			email: "margaret@example.com",
			emailVerified: false,
		});

		expect(location).toBe("/sign-in?error=unable_to_create_user");
		expect(cookie).not.toContain("session_token");

		// The address's real owner later gets a User no GitHub account is linked to.
		const owner = await userFor(await signInWithLink("margaret@example.com"));
		const accounts = await db
			.select()
			.from(account)
			.where(eq(account.userId, owner?.id ?? ""));
		expect(accounts.map((a) => a.providerId)).not.toContain("github");
	});

	it("offers no provider that isn't configured", async () => {
		const linkOnly = createAuth({
			db,
			secret: "test-secret-0123456789abcdefghijklmnop",
			baseURL: BASE_URL,
			sender: outboxSender(sent),
			rateLimit: false,
		});

		const response = await linkOnly.handler(
			new Request(`${BASE_URL}/api/auth/sign-in/social`, {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ provider: "google", callbackURL: "/" }),
			}),
		);

		expect(response.status).toBe(404);
	});
});
