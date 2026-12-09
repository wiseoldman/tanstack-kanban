import { TanStackDevtools } from "@tanstack/react-devtools";
import { createRootRoute, HeadContent, Scripts } from "@tanstack/react-router";
import { TanStackRouterDevtoolsPanel } from "@tanstack/react-router-devtools";
import type { ReactNode } from "react";

import { AppShell } from "#/features/shell/AppShell";

import appCss from "../styles.css?url";

// The commit this build was made from, inlined by vite.config.ts. It is the
// same in every environment the build is deployed to, so it is not
// environment config (ADR 0003). The release checks it to prove production
// serves the build that was tested.
declare const __BUILD_SHA__: string | undefined;

export const Route = createRootRoute({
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

function RootDocument({ children }: { children: ReactNode }) {
	return (
		<html lang="en">
			<head>
				<HeadContent />
			</head>
			<body className="bg-slate-50 font-sans text-slate-900 antialiased">
				<AppShell>{children}</AppShell>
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
