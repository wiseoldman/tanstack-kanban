import { type FormEvent, useId, useState } from "react";

import { AppMark } from "#/components/AppMark";
import { Button } from "#/components/ui/button";
import { Input } from "#/components/ui/input";
import { Label } from "#/components/ui/label";

import { MAGIC_LINK_TTL_SECONDS } from "./link-ttl";
import type { ProviderId } from "./providers";

/** `src/routes/api/preview/tester-sign-in.ts`, see preview-tester.ts. */
const PREVIEW_TESTER_ENDPOINT = "/api/preview/tester-sign-in";

const SEND_FAILED = "Couldn't send the link. Try again.";

const PROVIDER_NAMES: Record<ProviderId, string> = {
	google: "Google",
	github: "GitHub",
};

/** Asks for a magic link. The Better Auth call is passed in for tests. */
export type RequestLink = (request: {
	email: string;
	callbackURL: string;
	errorCallbackURL: string;
}) => Promise<{ error?: { message?: string } | null }>;

/**
 * Starts a Google or GitHub sign-in, which leaves the page on success. The
 * Better Auth call is passed in for tests.
 */
export type SignInWith = (request: {
	provider: ProviderId;
	callbackURL: string;
	errorCallbackURL: string;
}) => Promise<{ error?: { message?: string } | null }>;

/**
 * `/sign-in`: a button per configured provider, or enter an email, then
 * "check your email". `redirect` is where sign-in leads back to; `error` is
 * Better Auth's code when it failed (`INVALID_TOKEN` for an expired or used
 * link), and `provider` says which provider it came back from, if any.
 * `previewTester` adds a one-click tester sign-in, on preview deploys only.
 */
export function SignInPage({
	redirect,
	error,
	provider,
	providers,
	previewTester = false,
	requestLink,
	signInWith,
}: {
	redirect: string;
	error?: string;
	provider?: ProviderId;
	providers: ProviderId[];
	previewTester?: boolean;
	requestLink: RequestLink;
	signInWith: SignInWith;
}) {
	const [sentTo, setSentTo] = useState<string | null>(null);
	const [pending, setPending] = useState(false);
	const [leaving, setLeaving] = useState<ProviderId | null>(null);
	const [failure, setFailure] = useState<string | null>(null);
	const emailId = useId();
	const hasProviders = providers.length > 0;
	const errorCallbackURL = `/sign-in?redirect=${encodeURIComponent(redirect)}`;

	async function onProvider(id: ProviderId) {
		const startFailed = `Couldn't start signing in with ${PROVIDER_NAMES[id]}. Try again.`;
		setLeaving(id);
		setFailure(null);
		try {
			const result = await signInWith({
				provider: id,
				callbackURL: redirect,
				// Better Auth adds `error=…` when the provider's sign-in fails.
				errorCallbackURL: `${errorCallbackURL}&provider=${id}`,
			});
			if (!result.error) return; // the browser is on its way to the provider
			setFailure(result.error.message || startFailed);
		} catch {
			setFailure(startFailed);
		}
		setLeaving(null);
	}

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
				errorCallbackURL,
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
			{/* The page's one recognisable element; everything below stays quiet. */}
			<p className="mb-8 flex items-center gap-3 font-semibold text-xl tracking-tight">
				<AppMark className="size-10" />
				TanStack Kanban
			</p>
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
							{errorMessage(error, provider)}
						</p>
					) : (
						<p className="mt-3 text-muted-foreground">
							{hasProviders
								? "Continue with Google or GitHub, or we'll email you a link. No password needed."
								: "We'll email you a link to sign in. No password needed."}
						</p>
					)}
					{previewTester && (
						// A plain form post: the endpoint answers with a redirect to
						// the tester's sign-in link, which the browser follows.
						<form
							method="post"
							action={PREVIEW_TESTER_ENDPOINT}
							className="mt-6 flex flex-col gap-3"
						>
							<input type="hidden" name="redirect" value={redirect} />
							<Button type="submit" variant="secondary">
								Sign in as preview tester
							</Button>
							<p className="flex items-center gap-3 text-muted-foreground text-sm before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border">
								or
							</p>
						</form>
					)}
					{hasProviders && (
						<div className="mt-6 flex flex-col gap-3">
							{providers.map((id) => (
								<Button
									key={id}
									variant="outline"
									disabled={leaving !== null}
									onClick={() => onProvider(id)}
								>
									Continue with {PROVIDER_NAMES[id]}
								</Button>
							))}
							<p className="flex items-center gap-3 text-muted-foreground text-sm before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border">
								or
							</p>
						</div>
					)}
					<form
						className={`${hasProviders || previewTester ? "mt-3" : "mt-6"} flex flex-col gap-3`}
						onSubmit={onSubmit}
					>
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

/**
 * The alert for Better Auth's `error` code, after a link or a provider failed.
 * A provider whose email isn't verified can neither join an existing User
 * (`account_not_linked`) nor create one (`unable_to_create_user`).
 */
function errorMessage(error: string, provider?: ProviderId): string {
	if (provider) {
		const name = PROVIDER_NAMES[provider];
		return error === "account_not_linked" || error === "unable_to_create_user"
			? `${name} hasn't verified that email address, so it can't sign you in. Get a link by email instead.`
			: `Signing in with ${name} didn't work. Try again, or get a link by email.`;
	}
	return `${
		error === "INVALID_TOKEN"
			? "That sign-in link has expired or was already used."
			: "That sign-in link didn't work."
	} Enter your email to get a new one.`;
}
