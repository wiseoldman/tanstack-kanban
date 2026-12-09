import { latestLinkFor, type OutboxEntry, outbox } from "./outbox";
import type { AuthSettings } from "./settings";

/**
 * `GET /api/dev/outbox?email=…`: the newest magic link sent to that email, as
 * `{ url }`, for Playwright and /verify. Not found wherever the outbox isn't
 * readable (any Vercel deploy, or Resend configured), so it never answers in
 * production.
 */
export function outboxResponse(
	request: Request,
	settings: AuthSettings,
	entries: readonly OutboxEntry[] = outbox(),
): Response {
	if (!settings.outboxReadable) {
		return new Response("Not Found", { status: 404 });
	}
	const email = new URL(request.url).searchParams.get("email");
	if (!email) {
		return Response.json({ error: "Pass ?email=" }, { status: 400 });
	}
	const entry = latestLinkFor(email, entries);
	if (!entry) {
		return Response.json(
			{ error: `No link sent to ${email}` },
			{ status: 404 },
		);
	}
	return Response.json({ url: entry.url });
}
