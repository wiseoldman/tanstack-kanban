import { AsyncLocalStorage } from "node:async_hooks";

import type { Auth } from "./auth";
import { safeRedirect } from "./guard";
import type { AuthSettings } from "./settings";

/** A tester link being asked for: the link lands in `url`. */
interface PendingLink {
	email: string;
	url?: string;
}

/** The tester link being asked for in this request, if any. */
const pending = new AsyncLocalStorage<PendingLink>();

/**
 * Called by Better Auth's magic-link sender before it emails a link. Inside
 * `previewTesterResponse`, the tester's link is kept for the endpoint and true
 * comes back: send nothing. Everywhere else it returns false, so every other
 * link, the tester's from the email form included, is sent as usual.
 */
export function keepPreviewTesterLink(email: string, url: string): boolean {
	const request = pending.getStore();
	if (!request || request.email !== email.toLowerCase()) return false;
	request.url = url;
	return true;
}

/**
 * `POST /api/preview/tester-sign-in`: signs in as the preview tester with one
 * click (#158). It asks Better Auth for a magic link for `previewTesterEmail`,
 * keeps it instead of emailing it, and sends the browser to it, so the
 * sign-in is Better Auth's own verified magic link and the User is created
 * like any other. The form's `redirect` is where it lands; any email in the
 * request is ignored. Not found wherever `previewTesterEmail` is null, which is
 * everywhere but a preview deploy with PREVIEW_TESTER_EMAIL set.
 */
export async function previewTesterResponse(
	request: Request,
	settings: AuthSettings,
	getAuth: () => Promise<Auth>,
): Promise<Response> {
	const email = settings.previewTesterEmail;
	if (!email) return new Response("Not Found", { status: 404 });
	if (request.method !== "POST") {
		return new Response("Method Not Allowed", {
			status: 405,
			headers: { allow: "POST" },
		});
	}
	// A form on another site must not sign its visitors in as the tester.
	if (!sameOrigin(request)) return new Response("Forbidden", { status: 403 });

	const form = await request.formData().catch(() => new FormData());
	const redirect = safeRedirect(form.get("redirect"));
	const auth = await getAuth();
	const asked: PendingLink = { email };
	await pending.run(asked, () =>
		auth.api.signInMagicLink({
			body: {
				email,
				callbackURL: redirect,
				errorCallbackURL: `/sign-in?redirect=${encodeURIComponent(redirect)}`,
			},
			headers: request.headers,
		}),
	);
	if (!asked.url) throw new Error("Better Auth sent no preview tester link");
	return new Response(null, { status: 303, headers: { location: asked.url } });
}

/**
 * The browser's Origin names this host. Hosts only: behind Vercel's proxy the
 * function sees `http://` in `request.url` while the browser sends `https://`.
 */
function sameOrigin(request: Request): boolean {
	const origin = request.headers.get("origin");
	if (!origin) return false;
	try {
		return new URL(origin).host === new URL(request.url).host;
	} catch {
		return false; // "null" or garbage
	}
}
