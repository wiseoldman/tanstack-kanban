import { PlusIcon, TagsIcon, Trash2Icon } from "lucide-react";
import { type FormEvent, useId, useState } from "react";
import { toast } from "sonner";

import { Button } from "#/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuLabel,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu";
import { Input } from "#/components/ui/input";
import {
	Sheet,
	SheetContent,
	SheetDescription,
	SheetHeader,
	SheetTitle,
	SheetTrigger,
} from "#/components/ui/sheet";
import { ConfirmDelete } from "#/features/board/ConfirmDelete";
import { InlineName } from "#/features/board/InlineName";

import { type LabelView, Swatch } from "./LabelChip";
import { colorName } from "./label-colors";
import {
	isLabelColor,
	LABEL_COLORS,
	LABEL_NAME_MAX_LENGTH,
	type LabelColor,
} from "./label-text";

/** What the Labels panel can do with the Board's Labels. */
export interface LabelsPanelActions {
	create: (name: string, color: LabelColor) => Promise<void>;
	update: (
		labelId: string,
		changes: { name?: string; color?: LabelColor },
	) => Promise<void>;
	/** Deletes the Label for good, taking it off every Card. */
	delete: (labelId: string) => Promise<void>;
}

/**
 * The board header's Labels button and the panel it opens: the Board's
 * Labels, each renamed by clicking its name, recoloured from its swatch and
 * deleted after confirming, and a form to add one.
 */
export function LabelsPanel({
	labels,
	actions,
}: {
	labels: ReadonlyArray<LabelView>;
	actions: LabelsPanelActions;
}) {
	function nameTaken(name: string, exceptId?: string) {
		return labels.some(
			(label) =>
				label.id !== exceptId &&
				label.name.toLowerCase() === name.trim().toLowerCase(),
		);
	}

	async function rename(label: LabelView, name: string) {
		if (nameTaken(name, label.id)) {
			toast.error(`There's already a label named “${name.trim()}”.`);
			throw new Error("Name taken");
		}
		await actions.update(label.id, { name });
	}

	return (
		<Sheet>
			<SheetTrigger asChild>
				<Button variant="outline" size="sm">
					<TagsIcon aria-hidden="true" />
					Labels
				</Button>
			</SheetTrigger>
			<SheetContent className="w-full gap-0 sm:max-w-sm">
				<SheetHeader>
					<SheetTitle>Labels</SheetTitle>
					<SheetDescription>
						Click a name to rename it. Deleting a label takes it off every card.
					</SheetDescription>
				</SheetHeader>
				<div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pb-4">
					{labels.length === 0 ? (
						<p className="text-muted-foreground">No labels yet.</p>
					) : (
						<ul aria-label="Board labels" className="flex flex-col gap-1">
							{labels.map((label) => (
								<li
									key={label.id}
									aria-label={label.name}
									className="flex list-none items-center gap-1"
								>
									<ColorMenu
										label={`Colour of ${label.name}`}
										color={label.color}
										onChange={(color) =>
											void actions
												.update(label.id, { color })
												.catch(() =>
													toast.error("Couldn't change the colour. Try again."),
												)
										}
									/>
									<InlineName
										name={label.name}
										label="Label name"
										maxLength={LABEL_NAME_MAX_LENGTH}
										onRename={(name) => rename(label, name)}
										className="min-w-0 flex-1"
									/>
									<ConfirmDelete
										title={`Delete the label “${label.name}”?`}
										description="It is taken off every card and deleted for good."
										onConfirm={() =>
											void actions
												.delete(label.id)
												.catch(() =>
													toast.error("Couldn't delete the label. Try again."),
												)
										}
										trigger={
											<Button
												variant="ghost"
												size="icon-sm"
												aria-label={`Delete label ${label.name}`}
											>
												<Trash2Icon aria-hidden="true" />
											</Button>
										}
									/>
								</li>
							))}
						</ul>
					)}
					<NewLabelForm
						suggestedColor={nextLabelColor(labels)}
						nameTaken={(name) => nameTaken(name)}
						onCreate={actions.create}
					/>
				</div>
			</SheetContent>
		</Sheet>
	);
}

/**
 * The colour for a new Label: the first of LABEL_COLORS the Board doesn't
 * use yet, or round again once it uses them all.
 */
export function nextLabelColor(
	labels: ReadonlyArray<Pick<LabelView, "color">>,
): LabelColor {
	const unused = LABEL_COLORS.find(
		(color) => !labels.some((label) => label.color === color),
	);
	return unused ?? LABEL_COLORS[labels.length % LABEL_COLORS.length] ?? "teal";
}

function NewLabelForm({
	suggestedColor,
	nameTaken,
	onCreate,
}: {
	suggestedColor: LabelColor;
	nameTaken: (name: string) => boolean;
	onCreate: (name: string, color: LabelColor) => Promise<void>;
}) {
	const [name, setName] = useState("");
	const [color, setColor] = useState<LabelColor | null>(null);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const nameId = useId();
	const trimmed = name.trim();
	const chosenColor = color ?? suggestedColor;

	async function submit(event: FormEvent) {
		event.preventDefault();
		if (!trimmed || busy) return;
		if (nameTaken(trimmed)) {
			setError(`There's already a label named “${trimmed}”.`);
			return;
		}
		setBusy(true);
		setError(null);
		try {
			await onCreate(trimmed, chosenColor);
			setName("");
			setColor(null);
		} catch {
			setError("Couldn't add the label. Try again.");
		} finally {
			setBusy(false);
		}
	}

	return (
		<form onSubmit={submit} className="grid gap-2 border-t pt-4">
			<label htmlFor={nameId} className="font-medium text-sm">
				New label
			</label>
			<div className="flex items-center gap-1">
				<ColorMenu
					label="Colour of the new label"
					color={chosenColor}
					onChange={setColor}
				/>
				<Input
					id={nameId}
					value={name}
					onChange={(event) => {
						setName(event.target.value);
						setError(null);
					}}
					maxLength={LABEL_NAME_MAX_LENGTH}
					autoComplete="off"
					className="min-w-0 flex-1"
				/>
				<Button type="submit" size="sm" disabled={!trimmed || busy}>
					<PlusIcon aria-hidden="true" />
					Add
				</Button>
			</div>
			{error && (
				<p role="alert" className="text-destructive text-sm">
					{error}
				</p>
			)}
		</form>
	);
}

/** A swatch button that opens the eight colours to pick from. */
function ColorMenu({
	label,
	color,
	onChange,
}: {
	/** The button's accessible name, e.g. "Colour of Weeds". */
	label: string;
	color: LabelColor;
	onChange: (color: LabelColor) => void;
}) {
	return (
		<DropdownMenu>
			<DropdownMenuTrigger asChild>
				<Button
					type="button"
					variant="ghost"
					size="icon-sm"
					aria-label={`${label}: ${colorName(color)}`}
				>
					<Swatch color={color} className="size-4" />
				</Button>
			</DropdownMenuTrigger>
			<DropdownMenuContent align="start">
				<DropdownMenuLabel>Colour</DropdownMenuLabel>
				<DropdownMenuRadioGroup
					value={color}
					onValueChange={(value) =>
						isLabelColor(value) && value !== color && onChange(value)
					}
				>
					{LABEL_COLORS.map((option) => (
						<DropdownMenuRadioItem key={option} value={option}>
							<Swatch color={option} />
							{colorName(option)}
						</DropdownMenuRadioItem>
					))}
				</DropdownMenuRadioGroup>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
