import type { ReactNode } from "react";

import { AppMark } from "#/components/AppMark";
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
 * app's one toaster. `workspace` fills the slot above the navigation, and
 * `userMenu` the one at the bottom of the sidebar.
 *
 * On desktop the page sits in a rounded frame and the sidebar collapses to
 * icons with its button. `sidebarOpen` is the state to start in, read from
 * the cookie the sidebar writes on every toggle, so the server renders it as
 * it was left. Phones get a Sheet instead.
 */
export function AppShell({
	children,
	userMenu,
	workspace,
	sidebarOpen = true,
}: {
	children: ReactNode;
	userMenu?: ReactNode;
	workspace?: ReactNode;
	sidebarOpen?: boolean;
}) {
	return (
		<TooltipProvider>
			<SidebarProvider defaultOpen={sidebarOpen}>
				<AppSidebar userMenu={userMenu} workspace={workspace} />
				{/* min-w-0: as a flex item the page would otherwise grow to its
				    widest content, so a wide Board scrolls the whole document
				    sideways instead of its own Columns list. The border makes
				    the inset variant's rounded panel a frame. A page marked
				    FILLS_SCREEN (board/column-classes.ts: the board view and the
				    Template preview) gets exactly the screen's
				    height, less the frame's 0.5rem margins on desktop, so the
				    document never scrolls and its Columns scroll instead;
				    every other page grows and scrolls the document. */}
				<SidebarInset className="min-w-0 has-data-fills-screen:h-dvh md:border md:border-border md:has-data-fills-screen:h-[calc(100dvh-1rem)]">
					{/* Phones only: the menu button (44px, its icon on the page's
					    16px edge) and the app's name, so the bar says where you
					    are. The name is plain text, not a second home link:
					    Boards is one tap away in the menu. */}
					<header className="flex h-12 shrink-0 items-center gap-1 border-border border-b pr-4 pl-0.5 md:hidden">
						<SidebarTrigger aria-label="Open menu" className="size-11" />
						<span className="flex min-w-0 items-center gap-2 font-semibold">
							<AppMark className="size-5" />
							<span className="truncate">TanStack Kanban</span>
						</span>
					</header>
					{children}
				</SidebarInset>
				<Toaster />
			</SidebarProvider>
		</TooltipProvider>
	);
}
