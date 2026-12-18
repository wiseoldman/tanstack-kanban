import { LoaderCircle, MailCheck } from "lucide-react";
import { type FormEvent, useEffect, useId, useRef, useState } from "react";

import { AppMark } from "#/components/AppMark";
import { Button } from "#/components/ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
} from "#/components/ui/card";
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

/**
 * Every control on the page: a touch-sized 44px on phones, 40px from `sm`, so
 * the one task here is easy to hit with a thumb.
 */
const CONTROL = "h-11 w-full sm:h-10";

/**
 * The Card that holds each step: roomier from `sm`, and lifted off the light
 * backdrop by a soft shadow (dark relies on the surface step and ring).
 */
const CARD =
	"gap-6 shadow-[0_1px_2px_oklch(0_0_0/0.04),0_12px_32px_-12px_oklch(0_0_0/0.16)] [--card-spacing:--spacing(5)] sm:[--card-spacing:--spacing(8)] dark:shadow-none";

/** Each step's h1, the Card's title. */
const TITLE = "font-semibold text-xl tracking-tight outline-none";

/** The thin rule with "or" between ways to sign in. */
const DIVIDER =
	"flex items-center gap-3 text-muted-foreground text-sm before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border";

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
	// Kept after "Send another link", to fill the email field again.
	const [lastEmail, setLastEmail] = useState("");
	const [pending, setPending] = useState(false);
	const [leaving, setLeaving] = useState<ProviderId | null>(null);
	const [failure, setFailure] = useState<string | null>(null);
	const emailId = useId();
	const emailRef = useRef<HTMLInputElement>(null);
	const sentHeadingRef = useRef<HTMLHeadingElement>(null);
	// Moving between the form and "Check your email" replaces what had focus,
	// so focus follows: to the new heading, or back to the email field. Not on
	// the first render, where the browser's own focus stays.
	const switched = useRef(false);
	useEffect(() => {
		if (!switched.current) return;
		if (sentTo) sentHeadingRef.current?.focus();
		else emailRef.current?.focus();
	}, [sentTo]);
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
				switched.current = true;
				setLastEmail(email);
				setSentTo(email);
			}
		} catch {
			setFailure(SEND_FAILED);
		} finally {
			setPending(false);
		}
	}

	return (
		// The page is a quiet backdrop for one raised Card that holds the task. In
		// dark the page is already darker than a Card, so it stays as it is.
		<div className="min-h-svh bg-secondary dark:bg-background">
			{/* Anchored a little above the middle rather than centred, so the
			    mark and Card stay put when the form turns into "Check your
			    email". */}
			<main className="mx-auto flex w-full max-w-[25rem] flex-col px-4 pt-[max(1.5rem,14svh)] pb-8">
				{/* The page's one recognisable element, outside the Card and
				    level with its edge. */}
				<p className="mb-6 flex items-center gap-3 font-semibold text-xl tracking-tight">
					<AppMark className="size-10" />
					TanStack Kanban
				</p>
				{sentTo ? (
					<Card aria-live="polite" className={CARD}>
						<CardHeader className="gap-2">
							<span
								aria-hidden="true"
								className="mb-2 grid size-10 place-items-center rounded-lg bg-accent text-accent-foreground"
							>
								<MailCheck className="size-5" />
							</span>
							<h1 ref={sentHeadingRef} tabIndex={-1} className={TITLE}>
								Check your email
							</h1>
							<CardDescription className="text-pretty">
								We sent a sign-in link to{" "}
								<strong className="font-semibold text-foreground [overflow-wrap:anywhere]">
									{sentTo}
								</strong>
								. It works once, for {MAGIC_LINK_TTL_SECONDS / 60} minutes.
							</CardDescription>
						</CardHeader>
						<CardContent>
							<Button
								variant="outline"
								className={CONTROL}
								onClick={() => setSentTo(null)}
							>
								Send another link
							</Button>
						</CardContent>
					</Card>
				) : (
					<Card className={CARD}>
						<CardHeader className="gap-2">
							<h1 className={TITLE}>Sign in</h1>
							{error ? (
								<p
									role="alert"
									className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm"
								>
									{errorMessage(error, provider)}
								</p>
							) : (
								<CardDescription className="text-pretty">
									{hasProviders
										? "Continue with Google or GitHub, or we'll email you a link. No password needed."
										: "We'll email you a link to sign in. No password needed."}
								</CardDescription>
							)}
						</CardHeader>
						<CardContent className="flex flex-col gap-3">
							{previewTester && (
								// A plain form post: the endpoint answers with a redirect
								// to the tester's sign-in link, which the browser follows.
								<form
									method="post"
									action={PREVIEW_TESTER_ENDPOINT}
									className="flex flex-col gap-3"
								>
									<input type="hidden" name="redirect" value={redirect} />
									<Button type="submit" variant="secondary" className={CONTROL}>
										Sign in as preview tester
									</Button>
									<p className={DIVIDER}>or</p>
								</form>
							)}
							{hasProviders && (
								<div className="flex flex-col gap-3">
									{providers.map((id) => (
										<Button
											key={id}
											variant="outline"
											className={`${CONTROL} gap-2.5`}
											disabled={leaving !== null}
											aria-busy={leaving === id}
											onClick={() => onProvider(id)}
										>
											{leaving === id ? (
												<LoaderCircle
													aria-hidden="true"
													className="animate-spin"
												/>
											) : (
												<ProviderIcon id={id} />
											)}
											Continue with {PROVIDER_NAMES[id]}
										</Button>
									))}
									<p className={DIVIDER}>or</p>
								</div>
							)}
							<form className="flex flex-col gap-4" onSubmit={onSubmit}>
								<div className="flex flex-col gap-2">
									<Label htmlFor={emailId}>Email</Label>
									<Input
										ref={emailRef}
										id={emailId}
										name="email"
										type="email"
										autoComplete="email"
										autoCapitalize="none"
										spellCheck={false}
										// Back from "Send another link": the address is still there.
										defaultValue={lastEmail}
										required
										className={CONTROL}
									/>
								</div>
								<Button
									type="submit"
									className={CONTROL}
									disabled={pending}
									aria-busy={pending}
								>
									{pending && (
										<LoaderCircle aria-hidden="true" className="animate-spin" />
									)}
									{pending ? "Sending…" : "Email me a sign-in link"}
								</Button>
								{failure && (
									<p role="alert" className="text-destructive text-sm">
										{failure}
									</p>
								)}
							</form>
						</CardContent>
					</Card>
				)}
			</main>
		</div>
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

/**
 * The provider's own mark, as its sign-in button guidelines ask: Google's
 * four-colour G, and GitHub's Invertocat in the text colour so it follows the
 * theme. Decorative: the button's text names the provider.
 */
function ProviderIcon({ id }: { id: ProviderId }) {
	if (id === "google") {
		return (
			<svg aria-hidden="true" focusable="false" viewBox="0 0 24 24">
				<path
					fill="#4285F4"
					d="M23.52 12.27c0-.85-.08-1.67-.22-2.45H12v4.64h6.46a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.58-5.17 3.58-8.81Z"
				/>
				<path
					fill="#34A853"
					d="M12 24c3.24 0 5.96-1.07 7.94-2.91l-3.88-3.01c-1.07.72-2.45 1.15-4.06 1.15-3.13 0-5.78-2.11-6.72-4.95H1.27v3.11A12 12 0 0 0 12 24Z"
				/>
				<path
					fill="#FBBC05"
					d="M5.28 14.28A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.38-2.28V6.61H1.27a12 12 0 0 0 0 10.78l4.01-3.11Z"
				/>
				<path
					fill="#EA4335"
					d="M12 4.77c1.76 0 3.35.61 4.6 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.27 6.61l4.01 3.11C6.22 6.88 8.87 4.77 12 4.77Z"
				/>
			</svg>
		);
	}
	return (
		<svg aria-hidden="true" focusable="false" viewBox="0 0 16 16">
			<path
				fill="currentColor"
				d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z"
			/>
		</svg>
	);
}
