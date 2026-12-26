import { redirect } from "@tanstack/react-router";

import type { SessionUser } from "./auth";

export const SIGN_IN_PATH = "/sign-in";

/**
 * The root route's `beforeLoad`: signed out, every page but sign-in sends
 * the visitor to `/sign-in?redirect=<page>`; signed in, sign-in sends the
 * User on to that page. Returns the User for the router context. It only
 * steers navigation: server functions check the session themselves.
 */
export async function guard(
	location: { pathname: string; href: string; search: object },
	getUser: () => Promise<SessionUser | null>,
): Promise<{ user: SessionUser | null }> {
	const user = await getUser();
	const onSignIn = location.pathname === SIGN_IN_PATH;
	if (!user && !onSignIn) {
		throw redirect({ to: SIGN_IN_PATH, search: { redirect: location.href } });
	}
	if (user && onSignIn) {
		const target = (location.search as { redirect?: unknown }).redirect;
		throw redirect({ href: safeRedirect(target) });
	}
	return { user };
}

/** Stands in for this site's origin: only whether a path leaves it matters. */
const SITE = "http://site.invalid";

/**
 * `target`, encoded as a browser would, if it is a path on this site, else
 * `/`: never an open redirect. Browsers drop tabs and line breaks and read
 * `\` as `/`, so a path holding any of those is refused outright.
 */
export function safeRedirect(target: unknown): string {
	if (typeof target !== "string") return "/";
	if (!target.startsWith("/") || /[\t\n\r\\]/.test(target)) return "/";
	let url: URL;
	try {
		url = new URL(target, SITE);
	} catch {
		return "/";
	}
	if (url.origin !== SITE) return "/";
	// `/.//other.example` resolves to the path `//other.example`, which would
	// be another site the next time it is resolved.
	if (url.pathname.startsWith("//")) return "/";
	return url.pathname + url.search + url.hash;
}
