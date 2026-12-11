import { TagIcon } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "#/components/ui/button";

import type { LabelView } from "./LabelChip";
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

/**
 * The Labels button of the Card and New card dialogs. It opens the Board's
 * Labels panel stacked over them, with a tick box per Label for the Card,
 * and the panel's form to create a Label in a chosen colour, which picks it.
 * Closing it (Escape, Close, a click outside) returns to the dialog
 * underneath, with focus back on the button.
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
	const [open, setOpen] = useState(false);
	const button = useRef<HTMLButtonElement>(null);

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
				variant="outline"
				size="sm"
				aria-haspopup="dialog"
				onClick={() => setOpen(true)}
			>
				<TagIcon aria-hidden="true" />
				Labels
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
