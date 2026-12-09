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
 * ids; each change hands the new list to `onChange`.
 */
export function LabelFilter({
	labels,
	chosen,
	onChange,
}: {
	labels: ReadonlyArray<LabelView>;
	chosen: ReadonlyArray<string>;
	onChange: (chosen: string[]) => void;
}) {
	function toggle(labelId: string) {
		onChange(
			chosen.includes(labelId)
				? chosen.filter((id) => id !== labelId)
				: [...chosen, labelId],
		);
	}

	return (
		<div className="flex items-center gap-1">
			<Popover>
				<PopoverTrigger asChild>
					<Button variant="outline" size="sm" aria-label="Filter by label">
						<FilterIcon aria-hidden="true" />
						{chosen.length > 0 ? `Filter (${chosen.length})` : "Filter"}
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
				<Button variant="ghost" size="sm" onClick={() => onChange([])}>
					<XIcon aria-hidden="true" />
					Clear filter
				</Button>
			)}
		</div>
	);
}
