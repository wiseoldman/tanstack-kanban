import { PlusIcon, TagIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "#/components/ui/button";
import {
	Command,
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
import { LABEL_NAME_MAX_LENGTH } from "./label-text";

/**
 * What the label picker can do with the Labels chosen: those a Card carries
 * (saved at once), or the New card dialog's selection (saved with the Card).
 */
export interface LabelPickerActions {
	add: (labelId: string) => Promise<void>;
	remove: (labelId: string) => Promise<void>;
	/** Creates a Label on the Board with this name and chooses it. */
	create: (name: string) => Promise<void>;
}

/**
 * The Labels button of the Card and New card dialogs: lists the Board's
 * Labels, ticking the chosen ones, and picking one adds or removes it.
 * Typing a name the Board has no Label for offers to create it.
 */
export function LabelPicker({
	labels,
	carried,
	actions,
}: {
	labels: ReadonlyArray<LabelView>;
	/** The ids of the Labels the Card carries. */
	carried: ReadonlyArray<string>;
	actions: LabelPickerActions;
}) {
	const [search, setSearch] = useState("");
	const name = search.trim();
	const exists = labels.some(
		(label) => label.name.toLowerCase() === name.toLowerCase(),
	);

	function toggle(labelId: string) {
		const save = carried.includes(labelId)
			? actions.remove(labelId)
			: actions.add(labelId);
		save.catch(() =>
			toast.error("Couldn't change the card's labels. Try again."),
		);
	}

	function create() {
		setSearch("");
		actions
			.create(name)
			.catch(() =>
				toast.error(`Couldn't create the label “${name}”. Try again.`),
			);
	}

	return (
		<Popover onOpenChange={() => setSearch("")}>
			<PopoverTrigger asChild>
				<Button variant="outline" size="sm">
					<TagIcon aria-hidden="true" />
					Labels
				</Button>
			</PopoverTrigger>
			<PopoverContent align="start" className="w-64 p-0">
				<Command label="Find or create a label">
					<CommandInput
						placeholder="Find or create a label…"
						value={search}
						onValueChange={setSearch}
						maxLength={LABEL_NAME_MAX_LENGTH}
					/>
					<CommandList>
						{!name && labels.length === 0 && (
							<p className="py-6 text-center text-sm">
								No labels yet. Type a name.
							</p>
						)}
						<CommandGroup>
							{labels.map((label) => (
								<CommandItem
									key={label.id}
									value={label.name}
									data-checked={carried.includes(label.id)}
									onSelect={() => toggle(label.id)}
								>
									<Swatch color={label.color} />
									<span className="truncate">{label.name}</span>
								</CommandItem>
							))}
						</CommandGroup>
						{name && !exists && (
							<CommandGroup forceMount>
								<CommandItem
									forceMount
									value={`create:${name}`}
									onSelect={create}
								>
									<PlusIcon aria-hidden="true" />
									<span className="truncate">Create “{name}”</span>
								</CommandItem>
							</CommandGroup>
						)}
					</CommandList>
				</Command>
			</PopoverContent>
		</Popover>
	);
}
