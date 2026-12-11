import { createFileRoute } from "@tanstack/react-router";
import {
	getPreviewTesterOffered,
	getSignInProviders,
} from "#/features/auth/auth.functions";
import { authClient } from "#/features/auth/auth-client";
import { safeRedirect } from "#/features/auth/guard";
import { isProviderId, type ProviderId } from "#/features/auth/providers";
import { SignInPage } from "#/features/auth/SignInPage";

export const Route = createFileRoute("/sign-in")({
	validateSearch: (
		search: Record<string, unknown>,
	): { redirect?: string; error?: string; provider?: ProviderId } => ({
		redirect: typeof search.redirect === "string" ? search.redirect : undefined,
		error: typeof search.error === "string" ? search.error : undefined,
		provider: isProviderId(search.provider) ? search.provider : undefined,
	}),
	loader: async () => {
		const [providers, previewTester] = await Promise.all([
			getSignInProviders(),
			getPreviewTesterOffered(),
		]);
		return { providers, previewTester };
	},
	head: () => ({ meta: [{ title: "Sign in · TanStack Kanban" }] }),
	component: SignIn,
});

function SignIn() {
	const { redirect, error, provider } = Route.useSearch();
	const { providers, previewTester } = Route.useLoaderData();
	return (
		<SignInPage
			redirect={safeRedirect(redirect)}
			error={error}
			provider={provider}
			providers={providers}
			previewTester={previewTester}
			requestLink={(request) => authClient().signIn.magicLink(request)}
			signInWith={(request) => authClient().signIn.social(request)}
		/>
	);
}
