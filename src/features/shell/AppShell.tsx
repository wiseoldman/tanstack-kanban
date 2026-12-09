import type { ReactNode } from "react";

import {
	SidebarInset,
	SidebarProvider,
	SidebarTrigger,
} from "#/components/ui/sidebar";
import { Toaster } from "#/components/ui/sonner";
import { TooltipProvider } from "#/components/ui/tooltip";

import { AppSidebar } from "./AppSidebar";

/**
 * The layout every page lives in: the sidebar, the page beside it, and the
 * app's one toaster. `userMenu` fills the slot at the bottom of the sidebar.
 *
 * On desktop the page sits in a rounded frame and the sidebar collapses to
 * icons (its button, Ctrl/Cmd+B or its rail). `sidebarOpen` is the state to
 * start in, read from the cookie the sidebar writes on every toggle, so the
 * server renders it as it was left. Phones get a Sheet instead.
 */
export function AppShell({
	children,
	userMenu,
	sidebarOpen = true,
}: {
	children: ReactNode;
	userMenu?: ReactNode;
	sidebarOpen?: boolean;
}) {
	return (
		<TooltipProvider>
			<SidebarProvider defaultOpen={sidebarOpen}>
				<AppSidebar userMenu={userMenu} />
				{/* min-w-0: as a flex item the page would otherwise grow to its
				    widest content, so a wide Board scrolls the whole document
				    sideways instead of its own Columns list. The border makes
				    the inset variant's rounded panel a frame. */}
				<SidebarInset className="min-w-0 md:border md:border-border">
					<header className="flex h-12 items-center border-border border-b px-2 md:hidden">
						<SidebarTrigger aria-label="Open menu" />
					</header>
					{children}
				</SidebarInset>
				<Toaster />
			</SidebarProvider>
		</TooltipProvider>
	);
}
