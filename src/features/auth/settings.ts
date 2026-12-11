import { onVercelDeploy } from "#/db";

import { PROVIDER_IDS, type ProviderId } from "./providers";

type Env = Record<string, string | undefined>;

/** Where magic links go: Resend's email API, or the in-process outbox. */
export type SenderSettings =
	| { kind: "resend"; apiKey: string; from: string }
	| { kind: "outbox" };

/** A fixed URL, or the hosts Better Auth may take its URL from per request. */
export type BaseURLSettings =
	| string
	| { allowedHosts: string[]; protocol: "http" | "https" };

export interface OAuthClient {
	clientId: string;
	clientSecret: string;
}

/** Only the configured providers have an entry. */
export type ProviderSettings = Partial<Record<ProviderId, OAuthClient>>;

export interface AuthSettings {
	secret: string;
	baseURL: BaseURLSettings;
	sender: SenderSettings;
	providers: ProviderSettings;
	/** Whether the dev and test-only outbox endpoint may answer. */
	outboxReadable: boolean;
	/**
	 * The email the one-click "Sign in as preview tester" button signs in as,
	 * or null wherever that button and its endpoint must not exist.
	 */
	previewTesterEmail: string | null;
}

// Signs local sessions only: a Vercel deploy refuses to start without its own.
const LOCAL_DEV_SECRET = "local-dev-only-7f3a9c1e5b8d2f4a6c0e9b1d3f5a7c9e";

/**
 * Auth config from `process.env`, read at request time (ADR 0003). A Vercel
 * deploy must set its secret and Resend, and never exposes the outbox: an
 * outbox there would let anyone read anyone's sign-in link. Everywhere else
 * (dev, e2e, /verify) links go to the outbox unless Resend is set.
 */
export function authSettings(env: Env = process.env): AuthSettings {
	const hosted = onVercelDeploy(env);
	const { BETTER_AUTH_SECRET, BETTER_AUTH_URL, RESEND_API_KEY, RESEND_FROM } =
		env;

	if (hosted && !BETTER_AUTH_SECRET) {
		throw new Error("BETTER_AUTH_SECRET is not set in this Vercel environment");
	}
	if (Boolean(RESEND_API_KEY) !== Boolean(RESEND_FROM)) {
		// Half a Resend config would quietly fall back to the outbox locally.
		throw new Error("Set both RESEND_API_KEY and RESEND_FROM, or neither");
	}
	const resend =
		RESEND_API_KEY && RESEND_FROM
			? { kind: "resend" as const, apiKey: RESEND_API_KEY, from: RESEND_FROM }
			: undefined;
	if (hosted && !resend) {
		throw new Error(
			"RESEND_API_KEY and RESEND_FROM must be set in this Vercel environment",
		);
	}

	return {
		secret: BETTER_AUTH_SECRET || LOCAL_DEV_SECRET,
		baseURL: BETTER_AUTH_URL || deployHosts(env, hosted),
		sender: resend ?? { kind: "outbox" },
		outboxReadable: !hosted && !resend,
		providers: providerSettings(env),
		previewTesterEmail: previewTesterEmail(env),
	};
}

/**
 * Only a preview deploy with PREVIEW_TESTER_EMAIL set, which only
 * kanban-staging's Preview target has. Previews sit behind Vercel deployment
 * protection and use a Neon branch copied from test, never production, so a
 * password-less tester User is acceptable there and nowhere else (#158).
 */
function previewTesterEmail(env: Env): string | null {
	if (env.VERCEL_ENV !== "preview") return null;
	return env.PREVIEW_TESTER_EMAIL?.trim().toLowerCase() || null;
}

/**
 * Google and GitHub, each when its client id and secret are both set. Their
 * callback URLs are registered for staging's and production's fixed domains
 * only, so a preview deploy never offers them, whatever its variables say.
 * Half a pair leaves that provider off and logs why, so a typo in one
 * variable never takes magic links down with it.
 */
function providerSettings(env: Env): ProviderSettings {
	const providers: ProviderSettings = {};
	if (env.VERCEL_ENV === "preview") return providers;
	for (const id of PROVIDER_IDS) {
		const prefix = id.toUpperCase();
		const clientId = env[`${prefix}_CLIENT_ID`];
		const clientSecret = env[`${prefix}_CLIENT_SECRET`];
		if (Boolean(clientId) !== Boolean(clientSecret)) {
			console.error(
				`${id} sign-in is off: set both ${prefix}_CLIENT_ID and ${prefix}_CLIENT_SECRET, or neither`,
			);
			continue;
		}
		if (clientId && clientSecret) providers[id] = { clientId, clientSecret };
	}
	return providers;
}

/**
 * Preview URLs change on every deploy, so without BETTER_AUTH_URL the URL
 * comes from the request, limited to the hosts Vercel says this deploy has.
 */
function deployHosts(env: Env, hosted: boolean): BaseURLSettings {
	if (!hosted) {
		return { allowedHosts: ["localhost:*", "127.0.0.1:*"], protocol: "http" };
	}
	const hosts = [
		env.VERCEL_URL,
		env.VERCEL_BRANCH_URL,
		env.VERCEL_PROJECT_PRODUCTION_URL,
	].filter((host): host is string => Boolean(host));
	return { allowedHosts: hosts, protocol: "https" };
}
