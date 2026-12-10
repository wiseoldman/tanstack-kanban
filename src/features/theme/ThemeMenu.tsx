import { type LucideIcon, Monitor, Moon, Sun } from "lucide-react";
import { useId } from "react";

import {
	DropdownMenuGroup,
	DropdownMenuLabel,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
} from "#/components/ui/dropdown-menu";
import { useTheme } from "./ThemeProvider";
import { parseTheme, type Theme } from "./theme";

const CHOICES = [
	{ value: "system", label: "System", Icon: Monitor },
	{ value: "light", label: "Light", Icon: Sun },
	{ value: "dark", label: "Dark", Icon: Moon },
] satisfies { value: Theme; label: string; Icon: LucideIcon }[];

/** System, Light and Dark as ticked items, for a dropdown menu's content. */
export function ThemeMenuItems() {
	const { theme, setTheme } = useTheme();
	const labelId = useId();
	return (
		<DropdownMenuGroup>
			<DropdownMenuLabel id={labelId}>Theme</DropdownMenuLabel>
			<DropdownMenuRadioGroup
				aria-labelledby={labelId}
				value={theme}
				onValueChange={(value) => setTheme(parseTheme(value))}
			>
				{CHOICES.map(({ value, label, Icon }) => (
					<DropdownMenuRadioItem key={value} value={value}>
						<Icon aria-hidden="true" />
						{label}
					</DropdownMenuRadioItem>
				))}
			</DropdownMenuRadioGroup>
		</DropdownMenuGroup>
	);
}
