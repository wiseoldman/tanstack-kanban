import { ChevronsUpDown, LogOut } from "lucide-react";

import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu";
import {
	SidebarMenu,
	SidebarMenuButton,
	SidebarMenuItem,
} from "#/components/ui/sidebar";

import type { SessionUser } from "./auth";

/** The sidebar's User menu: who is signed in, and Sign out. */
export function UserMenu({
	user,
	onSignOut,
}: {
	user: SessionUser;
	onSignOut: () => void;
}) {
	return (
		<SidebarMenu>
			<SidebarMenuItem>
				<DropdownMenu>
					<DropdownMenuTrigger asChild>
						<SidebarMenuButton aria-label={`User menu for ${user.name}`}>
							<span className="truncate">{user.name}</span>
							<ChevronsUpDown aria-hidden="true" className="ml-auto" />
						</SidebarMenuButton>
					</DropdownMenuTrigger>
					<DropdownMenuContent side="top" align="start" className="min-w-56">
						<DropdownMenuLabel className="font-normal">
							<span className="block font-medium">{user.name}</span>
							<span className="block truncate text-muted-foreground text-xs">
								{user.email}
							</span>
						</DropdownMenuLabel>
						<DropdownMenuSeparator />
						<DropdownMenuItem onSelect={onSignOut}>
							<LogOut aria-hidden="true" />
							Sign out
						</DropdownMenuItem>
					</DropdownMenuContent>
				</DropdownMenu>
			</SidebarMenuItem>
		</SidebarMenu>
	);
}
