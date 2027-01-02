import {
	useMutation,
	useQuery,
	useQueryClient,
	useSuspenseQuery,
} from "@tanstack/react-query";
import { createFileRoute, useRouter } from "@tanstack/react-router";

import { authClient } from "#/features/auth/auth-client";
import type { ProviderId } from "#/features/auth/providers";
import {
	SettingsPage,
	type SettingsTab,
} from "#/features/settings/SettingsPage";
import {
	deleteUserFn,
	renameUserFn,
	unlinkProviderFn,
} from "#/features/settings/settings.functions";
import { settingsQuery } from "#/features/settings/settings.query";
import { renameWorkspaceFn } from "#/features/workspaces/rename.functions";
import { currentWorkspaceQuery } from "#/features/workspaces/workspace-queries";
import { leaveSignedOut } from "#/query-client";

/** `?tab=workspace` shows the Workspace tab; Account, the default, has no param. */
type SettingsSearch = { tab?: "workspace"; error?: string };

export const Route = createFileRoute("/settings")({
	// A provider's link comes back here, with `error` when it didn't link.
	validateSearch: (search: Record<string, unknown>): SettingsSearch => ({
		tab: search.tab === "workspace" ? "workspace" : undefined,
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
	const { tab = "account", error } = Route.useSearch();
	const navigate = Route.useNavigate();
	// The root loader has put it in the cache, as for the sidebar.
	const { data: workspace } = useQuery(currentWorkspaceQuery);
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

	const renameWorkspace = useMutation({
		mutationFn: (data: { workspaceId: string; name: string }) =>
			renameWorkspaceFn({ data }),
		// Every cached Workspace read, so the sidebar shows the new name.
		onSuccess: () =>
			queryClient.invalidateQueries({ queryKey: ["workspaces"] }),
	});

	const unlink = useMutation({
		mutationFn: (provider: ProviderId) =>
			unlinkProviderFn({ data: { provider } }),
		onSuccess: refreshSettings,
	});

	const deleteUser = useMutation({
		mutationFn: () => deleteUserFn(),
		onSuccess: () => leaveSignedOut(router, queryClient),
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
			tab={tab}
			onTabChange={(next: SettingsTab) =>
				void navigate({
					search: next === "workspace" ? { tab: next } : {},
				})
			}
			workspace={workspace}
			onRenameWorkspace={async (name) => {
				if (!workspace) return;
				await renameWorkspace.mutateAsync({ workspaceId: workspace.id, name });
			}}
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
