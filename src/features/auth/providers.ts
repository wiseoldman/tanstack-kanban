// Safe for the browser: no server imports, so the sign-in page and route can
// use it. settings.ts reads which of these are configured.

/** The OAuth providers a User may sign in with, besides magic links. */
export const PROVIDER_IDS = ["google", "github"] as const;
export type ProviderId = (typeof PROVIDER_IDS)[number];

export function isProviderId(value: unknown): value is ProviderId {
	return PROVIDER_IDS.includes(value as ProviderId);
}
