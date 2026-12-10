import { createFileRoute } from "@tanstack/react-router";
import { getSignInProviders } from "#/features/auth/auth.functions";
import { authClient } from "#/features/auth/auth-client";
import { safeRedirect } from "#/features/auth/guard";
import { SignInPage } from "#/features/auth/SignInPage";

export const Route = createFileRoute("/sign-in")({
	validateSearch: (
		search: Record<string, unknown>,
	): { redirect?: string; error?: string; provider?: string } => ({
		redirect: typeof search.redirect === "string" ? search.redirect : undefined,
		error: typeof search.error === "string" ? search.error : undefined,
		provider: typeof search.provider === "string" ? search.provider : undefined,
	}),
	loader: () => getSignInProviders(),
	head: () => ({ meta: [{ title: "Sign in · TanStack Kanban" }] }),
	component: SignIn,
});

function SignIn() {
	const { redirect, error, provider } = Route.useSearch();
	const providers = Route.useLoaderData();
	return (
		<SignInPage
			redirect={safeRedirect(redirect)}
			error={error}
			provider={provider}
			providers={providers}
			requestLink={(request) => authClient().signIn.magicLink(request)}
			signInWith={(request) => authClient().signIn.social(request)}
		/>
	);
}
