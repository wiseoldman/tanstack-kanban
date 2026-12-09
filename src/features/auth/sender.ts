import { MAGIC_LINK_TTL_SECONDS } from "./link-ttl";
import { type OutboxEntry, outbox } from "./outbox";

/** Delivers a sign-in link to an email address. */
export interface MagicLinkSender {
	send(message: { email: string; url: string }): Promise<void>;
}

/**
 * Logs each link and keeps it in `entries`, for local dev, e2e and /verify,
 * which need no email secrets (ADR 0004).
 */
export function outboxSender(
	entries: OutboxEntry[] = outbox(),
): MagicLinkSender {
	return {
		async send({ email, url }) {
			entries.push({ email, url, sentAt: new Date() });
			console.log(`Magic link for ${email}: ${url}`);
		},
	};
}

/** Sends the link by email through Resend, for hosted environments. */
export function resendSender({
	apiKey,
	from,
}: {
	apiKey: string;
	from: string;
}): MagicLinkSender {
	return {
		async send({ email, url }) {
			const { Resend } = await import("resend");
			const { error } = await new Resend(apiKey).emails.send({
				from,
				to: email,
				subject: "Sign in to TanStack Kanban",
				text: `Open this link to sign in to TanStack Kanban:\n\n${url}\n\nIt works once and expires in ${MAGIC_LINK_TTL_SECONDS / 60} minutes. If you didn't ask for it, ignore this email.`,
			});
			if (error) {
				throw new Error(
					`Resend could not send the sign-in link: ${error.message}`,
				);
			}
		},
	};
}
