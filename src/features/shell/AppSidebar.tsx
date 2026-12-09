import { Link, useRouterState } from "@tanstack/react-router";
import { type ReactNode, useEffect } from "react";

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

/** The app's navigation: always shown on desktop, a Sheet on phones. */
export function AppSidebar({ userMenu }: { userMenu?: ReactNode }) {
	const pathname = useRouterState({ select: (s) => s.location.pathname });
	const { setOpenMobile } = useSidebar();

	// The phone Sheet closes whenever the page changes, however that happened.
	// biome-ignore lint/correctness/useExhaustiveDependencies: pathname is the trigger, not a value read.
	useEffect(() => {
		setOpenMobile(false);
	}, [pathname, setOpenMobile]);

	return (
		<Sidebar>
			<SidebarHeader>
				<Link to="/" className="px-2 py-1 font-semibold text-lg">
					TanStack Kanban
				</Link>
			</SidebarHeader>
			<SidebarContent>
				<SidebarGroup>
					<SidebarGroupContent>
						<nav aria-label="Main">
							<SidebarMenu>
								{navItems.map(({ to, label, icon: Icon }) => (
									<SidebarMenuItem key={to}>
										<SidebarMenuButton asChild>
											{/* The Link decides what is current, for both aria-current
											    and the highlight (data-active), so they can't disagree.
											    Boards is current only on `/`; the others also on pages
											    under them. */}
											<Link
												to={to}
												activeOptions={{ exact: to === "/" }}
												activeProps={{ "data-active": true }}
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
			{/* The signed-in User's menu goes here (sign-in ticket). */}
			<SidebarFooter>{userMenu}</SidebarFooter>
		</Sidebar>
	);
}
