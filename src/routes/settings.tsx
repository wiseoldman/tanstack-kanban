import {
	useMutation,
	useQueryClient,
	useSuspenseQuery,
} from "@tanstack/react-query";
import { createFileRoute, useRouter } from "@tanstack/react-router";

import { authClient } from "#/features/auth/auth-client";
import { SIGN_IN_PATH } from "#/features/auth/guard";
import type { ProviderId } from "#/features/auth/providers";
import { SettingsPage } from "#/features/settings/SettingsPage";
import {
	deleteUserFn,
	renameUserFn,
	unlinkProviderFn,
} from "#/features/settings/settings.functions";
import { settingsQuery } from "#/features/settings/settings.query";

export const Route = createFileRoute("/settings")({
	// A provider's link comes back here, with `error` when it didn't link.
	validateSearch: (search: Record<string, unknown>): { error?: string } => ({
		error: typeof search.error === "string" ? search.error : undefined,
	}),
	// Fetches only what isn't cached yet. The page refreshes older data itself,
	// in the background, so a failed refresh leaves the page as it was.
	loader: async ({ context }) => {
		await context.queryClient.ensureQueryData(settingsQuery);
	},
	head: () => ({ meta: [{ title: "Settings · TanStack Kanban" }] }),
	component: Settings,
});

function Settings() {
	const { settings, configured } = useSuspenseQuery(settingsQuery).data;
	const { error } = Route.useSearch();
	const router = useRouter();
	const queryClient = useQueryClient();

	const refreshSettings = () =>
		queryClient.invalidateQueries({ queryKey: settingsQuery.queryKey });

	const rename = useMutation({
		mutationFn: (name: string) => renameUserFn({ data: { name } }),
		// The router keeps the signed-in User, so it refreshes too: the User
		// menu shows the new name.
		onSuccess: () => Promise.all([refreshSettings(), router.invalidate()]),
	});

	const unlink = useMutation({
		mutationFn: (provider: ProviderId) =>
			unlinkProviderFn({ data: { provider } }),
		onSuccess: refreshSettings,
	});

	const deleteUser = useMutation({
		mutationFn: () => deleteUserFn(),
		onSuccess: async () => {
			await router.navigate({ to: SIGN_IN_PATH });
			// Once Settings is gone, so it doesn't fetch again: the next User in
			// this browser must not see this one's data.
			queryClient.clear();
			await router.invalidate();
		},
	});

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

	return (
		<SettingsPage
			settings={settings}
			configured={configured}
			// Better Auth's codes (email_doesn't_match and the like) all mean
			// the same thing to fix, so the page only needs to know it failed.
			linkFailed={error !== undefined}
			onRename={async (name) => {
				await rename.mutateAsync(name);
			}}
			onLink={link}
			onUnlink={(provider) => unlink.mutateAsync(provider)}
			onDelete={() => deleteUser.mutateAsync()}
		/>
	);
}
