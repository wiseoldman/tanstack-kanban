import { type FormEvent, useId, useState } from "react";

import { Button } from "#/components/ui/button";
import { Input } from "#/components/ui/input";
import { Label } from "#/components/ui/label";

import { MAGIC_LINK_TTL_SECONDS } from "./link-ttl";

const SEND_FAILED = "Couldn't send the link. Try again.";

/** Asks for a magic link. The Better Auth call is passed in for tests. */
export type RequestLink = (request: {
	email: string;
	callbackURL: string;
	errorCallbackURL: string;
}) => Promise<{ error?: { message?: string } | null }>;

/**
 * `/sign-in`: enter an email, then "check your email". `redirect` is where
 * the link leads back to; `error` is Better Auth's code when a link failed
 * (`INVALID_TOKEN` for an expired or used one).
 */
export function SignInPage({
	redirect,
	error,
	requestLink,
}: {
	redirect: string;
	error?: string;
	requestLink: RequestLink;
}) {
	const [sentTo, setSentTo] = useState<string | null>(null);
	const [pending, setPending] = useState(false);
	const [failure, setFailure] = useState<string | null>(null);
	const emailId = useId();

	async function onSubmit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const email = String(new FormData(event.currentTarget).get("email")).trim();
		setPending(true);
		setFailure(null);
		try {
			const result = await requestLink({
				email,
				callbackURL: redirect,
				// Better Auth adds `error=…` to this when the link fails.
				errorCallbackURL: `/sign-in?redirect=${encodeURIComponent(redirect)}`,
			});
			if (result.error) {
				setFailure(result.error.message || SEND_FAILED);
			} else {
				setSentTo(email);
			}
		} catch {
			setFailure(SEND_FAILED);
		} finally {
			setPending(false);
		}
	}

	return (
		<main className="mx-auto flex min-h-svh w-full max-w-sm flex-col justify-center px-4 py-8">
			<p className="mb-6 font-semibold text-lg">TanStack Kanban</p>
			{sentTo ? (
				<section aria-live="polite">
					<h1 className="font-bold text-2xl tracking-tight">
						Check your email
					</h1>
					<p className="mt-3 text-muted-foreground">
						We sent a sign-in link to <strong>{sentTo}</strong>. It works once,
						for {MAGIC_LINK_TTL_SECONDS / 60} minutes.
					</p>
					<Button
						variant="outline"
						className="mt-6"
						onClick={() => setSentTo(null)}
					>
						Send another link
					</Button>
				</section>
			) : (
				<section>
					<h1 className="font-bold text-2xl tracking-tight">Sign in</h1>
					{error ? (
						<p
							role="alert"
							className="mt-3 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm"
						>
							{error === "INVALID_TOKEN"
								? "That sign-in link has expired or was already used."
								: "That sign-in link didn't work."}{" "}
							Enter your email to get a new one.
						</p>
					) : (
						<p className="mt-3 text-muted-foreground">
							We'll email you a link to sign in. No password needed.
						</p>
					)}
					<form className="mt-6 flex flex-col gap-3" onSubmit={onSubmit}>
						<Label htmlFor={emailId}>Email</Label>
						<Input
							id={emailId}
							name="email"
							type="email"
							autoComplete="email"
							required
						/>
						<Button type="submit" disabled={pending}>
							{pending ? "Sending…" : "Email me a sign-in link"}
						</Button>
						{failure && (
							<p role="alert" className="text-destructive text-sm">
								{failure}
							</p>
						)}
					</form>
				</section>
			)}
		</main>
	);
}
