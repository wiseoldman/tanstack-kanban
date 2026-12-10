import { createFileRoute, useRouter } from "@tanstack/react-router";

import { getSignInProviders } from "#/features/auth/auth.functions";
import { authClient } from "#/features/auth/auth-client";
import { SIGN_IN_PATH } from "#/features/auth/guard";
import type { ProviderId } from "#/features/auth/providers";
import { SettingsPage } from "#/features/settings/SettingsPage";
import {
	deleteUserFn,
	getSettings,
	renameUserFn,
	unlinkProviderFn,
} from "#/features/settings/settings.functions";

export const Route = createFileRoute("/settings")({
	// A provider's link comes back here, with `error` when it didn't link.
	validateSearch: (search: Record<string, unknown>): { error?: string } => ({
		error: typeof search.error === "string" ? search.error : undefined,
	}),
	loader: async () => {
		const [settings, configured] = await Promise.all([
			getSettings(),
			getSignInProviders(),
		]);
		return { settings, configured };
	},
	head: () => ({ meta: [{ title: "Settings · TanStack Kanban" }] }),
	component: Settings,
});

function Settings() {
	const { settings, configured } = Route.useLoaderData();
	const { error } = Route.useSearch();
	const router = useRouter();

	/** Invalidating re-runs the root's guard too, so the User menu shows the new name. */
	async function rename(name: string) {
		await renameUserFn({ data: { name } });
		await router.invalidate();
	}

	async function link(provider: ProviderId) {
		const result = await authClient().linkSocial({
			provider,
			callbackURL: "/settings",
			errorCallbackURL: "/settings",
		});
		if (result.error) {
			throw new Error(`Couldn't start linking. Try again.`);
		}
	}

	async function unlink(provider: ProviderId) {
		await unlinkProviderFn({ data: { provider } });
		await router.invalidate();
	}

	async function deleteMe() {
		await deleteUserFn();
		await router.navigate({ to: SIGN_IN_PATH });
		await router.invalidate();
	}

	return (
		<SettingsPage
			settings={settings}
			configured={configured}
			// Better Auth's codes (email_doesn't_match and the like) all mean
			// the same thing to fix, so the page only needs to know it failed.
			linkFailed={error !== undefined}
			onRename={rename}
			onLink={link}
			onUnlink={unlink}
			onDelete={deleteMe}
		/>
	);
}
