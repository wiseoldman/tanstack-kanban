import { LayoutGridIcon, LayoutTemplateIcon, SettingsIcon } from "lucide-react";

/** The pages the sidebar links to, in order. */
export const navItems = [
	{ to: "/", label: "Boards", icon: LayoutGridIcon },
	{ to: "/templates", label: "Templates", icon: LayoutTemplateIcon },
	{ to: "/settings", label: "Settings", icon: SettingsIcon },
] as const;
