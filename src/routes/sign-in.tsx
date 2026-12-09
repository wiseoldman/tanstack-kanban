import { createFileRoute } from "@tanstack/react-router";

import { authClient } from "#/features/auth/auth-client";
import { safeRedirect } from "#/features/auth/guard";
import { SignInPage } from "#/features/auth/SignInPage";

export const Route = createFileRoute("/sign-in")({
	validateSearch: (
		search: Record<string, unknown>,
	): { redirect?: string; error?: string } => ({
		redirect: typeof search.redirect === "string" ? search.redirect : undefined,
		error: typeof search.error === "string" ? search.error : undefined,
	}),
	head: () => ({ meta: [{ title: "Sign in · TanStack Kanban" }] }),
	component: SignIn,
});

function SignIn() {
	const { redirect, error } = Route.useSearch();
	return (
		<SignInPage
			redirect={safeRedirect(redirect)}
			error={error}
			requestLink={(request) => authClient().signIn.magicLink(request)}
		/>
	);
}
