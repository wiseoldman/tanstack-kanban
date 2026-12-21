import { FilterIcon, XIcon } from "lucide-react";

import { Button } from "#/components/ui/button";
import {
	Command,
	CommandEmpty,
	CommandGroup,
	CommandInput,
	CommandItem,
	CommandList,
} from "#/components/ui/command";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "#/components/ui/popover";

import { type LabelView, Swatch } from "./LabelChip";

/**
 * The board header's Filter: a list of the Board's Labels to choose from,
 * and Clear filter while any is chosen. `chosen` holds the chosen Labels'
 * ids; each change hands `onChange` a function from the chosen ids to the
 * new ones, so a second choice made before `chosen` catches up with the
 * first keeps both (#239). `inline` sizes it for
 * a Board's one-row header: as tall as its neighbours, and on a phone both
 * buttons show only their icons, to leave room for the Board's name (Clear
 * filter showing is what says a filter is on).
 */
export function LabelFilter({
	labels,
	chosen,
	onChange,
	inline = false,
}: {
	labels: ReadonlyArray<LabelView>;
	chosen: ReadonlyArray<string>;
	onChange: (update: (chosen: string[]) => string[]) => void;
	inline?: boolean;
}) {
	const size = inline ? "default" : "sm";
	const phoneHidden = inline ? "sr-only sm:not-sr-only" : undefined;

	function toggle(labelId: string) {
		onChange((ids) =>
			ids.includes(labelId)
				? ids.filter((id) => id !== labelId)
				: [...ids, labelId],
		);
	}

	return (
		<div className="flex items-center gap-1">
			<Popover>
				<PopoverTrigger asChild>
					<Button variant="outline" size={size} aria-label="Filter by label">
						<FilterIcon aria-hidden="true" />
						<span className={phoneHidden}>
							{chosen.length > 0 ? `Filter (${chosen.length})` : "Filter"}
						</span>
					</Button>
				</PopoverTrigger>
				<PopoverContent align="start" className="w-64 p-0">
					<Command label="Find a label">
						<CommandInput placeholder="Find a label…" />
						<CommandList>
							<CommandEmpty>
								{labels.length === 0 ? "No labels yet." : "No such label."}
							</CommandEmpty>
							<CommandGroup>
								{labels.map((label) => (
									<CommandItem
										key={label.id}
										value={label.name}
										data-checked={chosen.includes(label.id)}
										onSelect={() => toggle(label.id)}
									>
										<Swatch color={label.color} />
										<span className="truncate">{label.name}</span>
									</CommandItem>
								))}
							</CommandGroup>
						</CommandList>
					</Command>
				</PopoverContent>
			</Popover>
			{chosen.length > 0 && (
				<Button variant="ghost" size={size} onClick={() => onChange(() => [])}>
					<XIcon aria-hidden="true" />
					<span className={phoneHidden}>Clear filter</span>
				</Button>
			)}
		</div>
	);
}
