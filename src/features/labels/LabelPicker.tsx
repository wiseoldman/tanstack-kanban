import { TagIcon } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "#/components/ui/button";

import { LabelChips, type LabelView, Swatch } from "./LabelChip";
import { LabelsPanel } from "./LabelsPanel";
import type { LabelColor } from "./label-text";

/**
 * What the label picker can do: pick Labels for the Card (saved at once on
 * a Card, or the New card dialog's selection, saved with the Card), and
 * manage the Board's Labels as the Labels panel does.
 */
export interface LabelPickerActions {
	add: (labelId: string) => Promise<void>;
	remove: (labelId: string) => Promise<void>;
	/** Creates a Label on the Board in this colour, and picks it. */
	create: (name: string, color: LabelColor) => Promise<void>;
	update: (
		labelId: string,
		changes: { name?: string; color?: LabelColor },
	) => Promise<void>;
	/** Deletes the Label for good, taking it off every Card. */
	delete: (labelId: string) => Promise<void>;
}

/** The most dots on the button; the count beside them says the rest. */
const MAX_DOTS = 3;

/**
 * The Labels button of the Card and New card dialogs. It opens the Board's
 * Labels panel stacked over them, with a tick box per Label for the Card,
 * and the panel's form to create a Label in a chosen colour, which picks it.
 * Closing it (Escape, Close, a click outside) returns to the dialog
 * underneath, with focus back on the button. The button shows the Labels
 * carried: the only one's dot and name, or the first few's dots and a count,
 * and always names them all to screen readers. `asValue`, for the Card dialog's
 * side panel, makes the button the Card's Labels themselves, as chips without
 * a border around them, or Add labels when it has none.
 */
export function LabelPicker({
	labels,
	carried,
	actions,
	asValue = false,
}: {
	labels: ReadonlyArray<LabelView>;
	/** The ids of the Labels the Card carries. */
	carried: ReadonlyArray<string>;
	actions: LabelPickerActions;
	asValue?: boolean;
}) {
	const [open, setOpen] = useState(false);
	const button = useRef<HTMLButtonElement>(null);

	const picked = labels.filter((label) => carried.includes(label.id));
	const names = picked.map((label) => label.name);
	const showsChips = asValue && names.length > 0;
	// Several Labels show as a count, which starts the button's name too, so
	// that voice control finds the button by the words on it.
	const heading =
		!asValue && names.length > 1 ? `${names.length} labels` : "Labels";

	function toggle(labelId: string, on: boolean) {
		(on ? actions.add(labelId) : actions.remove(labelId)).catch(() =>
			toast.error("Couldn't change the card's labels. Try again."),
		);
	}

	return (
		<>
			<Button
				ref={button}
				type="button"
				variant={asValue ? "ghost" : "outline"}
				size="sm"
				aria-haspopup="dialog"
				aria-label={
					names.length > 0 ? `${heading}: ${names.join(", ")}` : undefined
				}
				className={
					showsChips
						? "h-auto min-w-0 shrink justify-start py-1"
						: asValue
							? undefined
							: "min-w-0 max-w-full"
				}
				onClick={() => setOpen(true)}
			>
				{showsChips ? (
					<LabelChips labels={labels} ids={carried} />
				) : names.length > 0 ? (
					<>
						<span className="flex shrink-0 -space-x-1">
							{picked.slice(0, MAX_DOTS).map((label) => (
								// The ring, in the dialog's colour, tells overlapping dots apart.
								<Swatch
									key={label.id}
									color={label.color}
									className={
										names.length > 1 ? "ring-2 ring-popover" : undefined
									}
								/>
							))}
						</span>
						<span className="truncate">
							{names.length > 1 ? heading : names[0]}
						</span>
					</>
				) : (
					<>
						<TagIcon aria-hidden="true" />
						{asValue ? "Add labels" : heading}
					</>
				)}
			</Button>
			<LabelsPanel
				labels={labels}
				actions={{
					create: actions.create,
					update: actions.update,
					delete: actions.delete,
				}}
				pick={{ carried, toggle }}
				open={open}
				onOpenChange={setOpen}
				onCloseAutoFocus={(event) => {
					event.preventDefault();
					button.current?.focus();
				}}
			/>
		</>
	);
}
