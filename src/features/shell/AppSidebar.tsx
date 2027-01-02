import { Link, useRouterState } from "@tanstack/react-router";
import { PanelLeftCloseIcon, PanelLeftOpenIcon } from "lucide-react";
import { type ReactNode, useEffect } from "react";

import { AppMark } from "#/components/AppMark";
import { Button } from "#/components/ui/button";
import {
	Sidebar,
	SidebarContent,
	SidebarFooter,
	SidebarGroup,
	SidebarGroupContent,
	SidebarHeader,
	SidebarMenu,
	SidebarMenuButton,
	SidebarMenuItem,
	useSidebar,
} from "#/components/ui/sidebar";

import { navItems } from "./nav-items";

/**
 * The app's navigation. On desktop it collapses to an icon rail; on phones
 * it is a Sheet.
 */
export function AppSidebar({
	userMenu,
	workspace,
}: {
	userMenu?: ReactNode;
	workspace?: ReactNode;
}) {
	const pathname = useRouterState({ select: (s) => s.location.pathname });
	const { setOpenMobile, state, isMobile } = useSidebar();
	const collapsed = state === "collapsed" && !isMobile;

	// The phone Sheet closes whenever the page changes, however that happened.
	// biome-ignore lint/correctness/useExhaustiveDependencies: pathname is the trigger, not a value read.
	useEffect(() => {
		setOpenMobile(false);
	}, [pathname, setOpenMobile]);

	return (
		<Sidebar variant="inset" collapsible="icon">
			{/* Expanded, the mark, the wordmark and the collapse button share a row;
			    collapsed, only the expand button is left. */}
			<SidebarHeader className="flex-row items-center justify-between group-data-[collapsible=icon]:justify-center">
				{!collapsed && (
					<Link
						to="/"
						className="flex min-w-0 items-center gap-2 rounded-md px-2 py-1 font-semibold"
					>
						<AppMark className="size-5" />
						<span className="truncate">TanStack Kanban</span>
					</Link>
				)}
				<CollapseButton />
			</SidebarHeader>
			<SidebarContent>
				{workspace && <SidebarGroup className="pb-0">{workspace}</SidebarGroup>}
				<SidebarGroup>
					<SidebarGroupContent>
						<nav aria-label="Main">
							{/* A small gap keeps each item its own target: hover and current
							    highlights never touch (#208). Same in the rail and the sheet. */}
							<SidebarMenu className="gap-1">
								{navItems.map(({ to, label, icon: Icon }) => (
									<SidebarMenuItem key={to}>
										{/* The tooltip shows only while collapsed. */}
										<SidebarMenuButton asChild tooltip={label}>
											{/* isCurrent decides both aria-current and the highlight
											    (data-active), so they can't disagree. The Link's own
											    active check is left exact and adds nothing: it only
											    matches where isCurrent already does. */}
											<Link
												to={to}
												activeOptions={{ exact: true }}
												activeProps={{}}
												{...(isCurrent(to, pathname) && {
													"aria-current": "page",
													"data-active": true,
												})}
											>
												<Icon aria-hidden="true" />
												<span>{label}</span>
											</Link>
										</SidebarMenuButton>
									</SidebarMenuItem>
								))}
							</SidebarMenu>
						</nav>
					</SidebarGroupContent>
				</SidebarGroup>
			</SidebarContent>
			<SidebarFooter>{userMenu}</SidebarFooter>
		</Sidebar>
	);
}

/**
 * Whether the sidebar item linking to `to` is the current one at `pathname`.
 * Boards is current on the Boards list (`/`) and on every Board under
 * `/boards/` (#238); the others on their own page and the pages under it.
 */
function isCurrent(to: string, pathname: string): boolean {
	if (to === "/") return pathname === "/" || pathname.startsWith("/boards/");
	return pathname === to || pathname.startsWith(`${to}/`);
}

/** Collapses the desktop sidebar to icons, or expands it. Not on phones. */
function CollapseButton() {
	const { state, isMobile, toggleSidebar } = useSidebar();
	if (isMobile) return null;
	const collapsed = state === "collapsed";
	const Icon = collapsed ? PanelLeftOpenIcon : PanelLeftCloseIcon;
	return (
		<Button
			variant="ghost"
			size="icon-sm"
			aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
			onClick={toggleSidebar}
		>
			<Icon aria-hidden="true" />
		</Button>
	);
}
