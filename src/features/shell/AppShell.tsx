import type { ReactNode } from "react";

import {
	SidebarInset,
	SidebarProvider,
	SidebarTrigger,
} from "#/components/ui/sidebar";
import { Toaster } from "#/components/ui/sonner";

import { AppSidebar } from "./AppSidebar";

/**
 * The layout every page lives in: the sidebar, the page beside it, and the
 * app's one toaster. `userMenu` fills the slot at the bottom of the sidebar.
 */
export function AppShell({
	children,
	userMenu,
}: {
	children: ReactNode;
	userMenu?: ReactNode;
}) {
	return (
		// Controlled open: on desktop the sidebar is always shown, so neither
		// the shortcut nor a trigger can collapse it. Phones use the Sheet.
		<SidebarProvider open onOpenChange={() => {}}>
			<AppSidebar userMenu={userMenu} />
			{/* min-w-0: as a flex item the page would otherwise grow to its
			    widest content, so a wide Board scrolls the whole document
			    sideways instead of its own Columns list. */}
			<SidebarInset className="min-w-0">
				<header className="flex h-12 items-center border-border border-b px-2 md:hidden">
					<SidebarTrigger aria-label="Open menu" />
				</header>
				{children}
			</SidebarInset>
			<Toaster />
		</SidebarProvider>
	);
}
