import { ChevronsUpDown, LogOut } from "lucide-react";

import { Avatar, AvatarFallback } from "#/components/ui/avatar";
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
	useSidebar,
} from "#/components/ui/sidebar";
import { ThemeMenuItems } from "#/features/theme/ThemeMenu";

import type { SessionUser } from "./auth";

/**
 * Up to two letters for the avatar: the first of the name's first and last
 * words. A default name is the email's local part, so `-`, `.` and `_`
 * split words too.
 */
function initials(name: string): string {
	const words = name.split(/[\s._-]+/).filter(Boolean);
	const first = words[0]?.[0] ?? "?";
	const last = words.length > 1 ? (words.at(-1)?.[0] ?? "") : "";
	return (first + last).toUpperCase();
}

/** The sidebar's User menu: who is signed in, the Theme, and Sign out. */
export function UserMenu({
	user,
	onSignOut,
}: {
	user: SessionUser;
	onSignOut: () => void;
}) {
	const { state, isMobile } = useSidebar();
	// Collapsed, the menu opens beside the icon rail instead of over the page.
	const beside = state === "collapsed" && !isMobile;
	return (
		<SidebarMenu>
			<SidebarMenuItem>
				<DropdownMenu>
					<DropdownMenuTrigger asChild>
						{/* Collapsed to icons, only the avatar shows. */}
						<SidebarMenuButton
							size="lg"
							aria-label={`User menu for ${user.name}`}
						>
							<Avatar className="rounded-lg">
								<AvatarFallback className="rounded-lg">
									{initials(user.name)}
								</AvatarFallback>
							</Avatar>
							<span className="truncate">{user.name}</span>
							<ChevronsUpDown aria-hidden="true" className="ml-auto" />
						</SidebarMenuButton>
					</DropdownMenuTrigger>
					<DropdownMenuContent
						side={beside ? "right" : "top"}
						align={beside ? "end" : "start"}
						className="min-w-56"
					>
						<DropdownMenuLabel className="font-normal">
							<span className="block font-medium">{user.name}</span>
							<span className="block truncate text-muted-foreground text-xs">
								{user.email}
							</span>
						</DropdownMenuLabel>
						<DropdownMenuSeparator />
						<ThemeMenuItems />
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
