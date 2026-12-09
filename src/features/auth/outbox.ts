/** A magic link the dev sender "sent", kept so e2e and /verify can open it. */
export interface OutboxEntry {
	email: string;
	url: string;
	sentAt: Date;
}

// Kept on globalThis so Vite's dev-server reloads keep the links already
// sent. It lives in this server process only, which is why it can't work on
// a hosted (serverless) deploy, and why those always use Resend.
const store = globalThis as { __kanbanOutbox?: OutboxEntry[] };

/** The process's outbox, newest entry last. */
export function outbox(): OutboxEntry[] {
	store.__kanbanOutbox ??= [];
	return store.__kanbanOutbox;
}

/** The newest link sent to `email` (any case), if any. */
export function latestLinkFor(
	email: string,
	entries: readonly OutboxEntry[] = outbox(),
): OutboxEntry | undefined {
	const wanted = email.trim().toLowerCase();
	return [...entries]
		.reverse()
		.find((entry) => entry.email.toLowerCase() === wanted);
}
