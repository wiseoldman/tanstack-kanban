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

/** `target` if it is a path on this site, else `/`: never an open redirect. */
export function safeRedirect(target: unknown): string {
	if (typeof target !== "string") return "/";
	const onSite =
		target.startsWith("/") &&
		!target.startsWith("//") &&
		!target.startsWith("/\\");
	return onSite ? target : "/";
}
