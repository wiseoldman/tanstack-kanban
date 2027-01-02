import { TanStackDevtools } from "@tanstack/react-devtools";
import type { QueryClient } from "@tanstack/react-query";
import { ReactQueryDevtoolsPanel } from "@tanstack/react-query-devtools";
import {
	createRootRouteWithContext,
	HeadContent,
	Scripts,
	useRouter,
} from "@tanstack/react-router";
import { TanStackRouterDevtoolsPanel } from "@tanstack/react-router-devtools";
import { type ReactNode, useEffect } from "react";

import { ActivityTabProvider } from "#/features/activity/ActivityTabProvider";
import { readActivityTab } from "#/features/activity/read-activity-tab";
import { getCurrentUser } from "#/features/auth/auth.functions";
import { authClient } from "#/features/auth/auth-client";
import { guard } from "#/features/auth/guard";
import { UserMenu } from "#/features/auth/UserMenu";
import { loadBoards } from "#/features/board/board-queries";
import { AppShell } from "#/features/shell/AppShell";
import { readSidebarOpen } from "#/features/shell/sidebar-state";
import { loadTemplates } from "#/features/templates/template-queries";
import { readTheme } from "#/features/theme/read-theme";
import { ThemedHtml, ThemeProvider } from "#/features/theme/ThemeProvider";
import {
	RememberWorkspace,
	WorkspaceSwitcher,
} from "#/features/workspaces/WorkspaceSwitcher";
import { loadCurrentWorkspace } from "#/features/workspaces/workspace-queries";
import { keepCacheFor, leaveSignedOut } from "#/query-client";

import appCss from "../styles.css?url";

// The commit this build was made from, inlined by vite.config.ts. It is the
// same in every environment the build is deployed to, so it is not
// environment config (ADR 0003). The release checks it to prove production
// serves the build that was tested.
declare const __BUILD_SHA__: string | undefined;

export const Route = createRootRouteWithContext<{
	queryClient: QueryClient;
}>()({
	// Every page is guarded: signed out, it redirects to /sign-in. The User
	// goes on the router context for the pages under it.
	// The sidebar's stored state, the Theme and the tab picked last on a Card
	// ride along, so the server renders the sidebar and a Card's tabs as they
	// were left and the page in the right colours.
	beforeLoad: async ({ context, location }) => {
		const { user } = await guard(location, () => getCurrentUser());
		if (user) keepCacheFor(context.queryClient, user.id);
		return {
			user,
			sidebarOpen: readSidebarOpen(),
			theme: readTheme(),
			activityTab: readActivityTab(),
		};
	},
	// The sidebar's Workspace, so the server renders it. A failure leaves the
	// sidebar without it rather than taking the page down.
	loader: async ({ context }) => {
		if (!context.user) return;
		await loadCurrentWorkspace(context.queryClient).catch(() => {});
	},
	head: () => ({
		meta: [
			{ charSet: "utf-8" },
			{ name: "viewport", content: "width=device-width, initial-scale=1" },
			{ title: "TanStack Kanban" },
			{
				name: "build-sha",
				content: typeof __BUILD_SHA__ === "string" ? __BUILD_SHA__ : "dev",
			},
		],
		links: [
			{ rel: "stylesheet", href: appCss },
			{ rel: "icon", type: "image/svg+xml", href: "/favicon.svg" },
		],
	}),
	shellComponent: RootDocument,
});

/**
 * Sets `data-hydrated` on <html> once React has hydrated the page. Until
 * then the server-rendered buttons and forms are on screen but nothing
 * listens to them, so a click or submit is lost. The e2e helpers wait for
 * this marker before acting (#125). A User can still lose a click made that
 * early: making the app itself catch it was judged not worth it.
 */
export function useHydratedMarker() {
	useEffect(() => {
		document.documentElement.dataset.hydrated = "true";
	}, []);
}

function RootDocument({ children }: { children: ReactNode }) {
	useHydratedMarker();
	const user = Route.useRouteContext({ select: (context) => context.user });
	const sidebarOpen = Route.useRouteContext({
		select: (context) => context.sidebarOpen,
	});
	const theme = Route.useRouteContext({ select: (context) => context.theme });
	const activityTab = Route.useRouteContext({
		select: (context) => context.activityTab,
	});
	const router = useRouter();
	const { queryClient } = router.options.context;

	/** The lists a switch shows, loaded before it. */
	function prepareWorkspace(workspaceId: string) {
		return Promise.all([
			loadBoards(queryClient, workspaceId, "active"),
			loadBoards(queryClient, workspaceId, "archived"),
			loadTemplates(queryClient, workspaceId),
		]);
	}

	async function signOut() {
		await authClient().signOut();
		await leaveSignedOut(router, queryClient);
	}

	return (
		<ThemeProvider initial={theme}>
			<ThemedHtml>
				<head>
					<HeadContent />
				</head>
				<body className="bg-background font-sans text-foreground antialiased">
					{/* Signed out, the only page is sign-in, which has no shell. */}
					{user ? (
						<AppShell
							sidebarOpen={sidebarOpen}
							userMenu={<UserMenu user={user} onSignOut={signOut} />}
							workspace={<WorkspaceSwitcher prepare={prepareWorkspace} />}
						>
							<RememberWorkspace />
							<ActivityTabProvider initial={activityTab}>
								{children}
							</ActivityTabProvider>
						</AppShell>
					) : (
						children
					)}
					<TanStackDevtools
						config={{ position: "bottom-right" }}
						plugins={[
							{
								name: "TanStack Router",
								render: <TanStackRouterDevtoolsPanel />,
							},
							{
								name: "React Query",
								render: <ReactQueryDevtoolsPanel />,
							},
						]}
					/>
					<Scripts />
				</body>
			</ThemedHtml>
		</ThemeProvider>
	);
}
