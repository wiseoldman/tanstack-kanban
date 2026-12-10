import { TanStackDevtools } from "@tanstack/react-devtools";
import {
	createRootRoute,
	HeadContent,
	Scripts,
	useRouter,
} from "@tanstack/react-router";
import { TanStackRouterDevtoolsPanel } from "@tanstack/react-router-devtools";
import { type ReactNode, useEffect } from "react";

import { getCurrentUser } from "#/features/auth/auth.functions";
import { authClient } from "#/features/auth/auth-client";
import { guard, SIGN_IN_PATH } from "#/features/auth/guard";
import { UserMenu } from "#/features/auth/UserMenu";
import { AppShell } from "#/features/shell/AppShell";
import { readSidebarOpen } from "#/features/shell/sidebar-state";

import appCss from "../styles.css?url";

// The commit this build was made from, inlined by vite.config.ts. It is the
// same in every environment the build is deployed to, so it is not
// environment config (ADR 0003). The release checks it to prove production
// serves the build that was tested.
declare const __BUILD_SHA__: string | undefined;

export const Route = createRootRoute({
	// Every page is guarded: signed out, it redirects to /sign-in. The User
	// goes on the router context for the pages under it.
	// The sidebar's stored state rides along, so the server renders the
	// sidebar collapsed or expanded as it was left.
	beforeLoad: async ({ location }) => ({
		...(await guard(location, () => getCurrentUser())),
		sidebarOpen: readSidebarOpen(),
	}),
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
	const router = useRouter();

	async function signOut() {
		await authClient().signOut();
		await router.navigate({ to: SIGN_IN_PATH });
		await router.invalidate();
	}

	return (
		<html lang="en">
			<head>
				<HeadContent />
			</head>
			<body className="bg-slate-50 font-sans text-slate-900 antialiased">
				{/* Signed out, the only page is sign-in, which has no shell. */}
				{user ? (
					<AppShell
						sidebarOpen={sidebarOpen}
						userMenu={<UserMenu user={user} onSignOut={signOut} />}
					>
						{children}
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
					]}
				/>
				<Scripts />
			</body>
		</html>
	);
}
