import { type FormEvent, useId, useState } from "react";
import { toast } from "sonner";

import { Button } from "#/components/ui/button";
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "#/components/ui/dialog";
import { Input } from "#/components/ui/input";
import { Label } from "#/components/ui/label";
import { failureText } from "#/features/board/limits";
import { LabelChips, type LabelView } from "#/features/labels/LabelChip";
import { LabelPicker } from "#/features/labels/LabelPicker";
import type { LabelColor } from "#/features/labels/label-text";

import { CARD_TITLE_MAX_LENGTH } from "./card-text";
import { DescriptionBox, isDescriptionTooLong } from "./DescriptionBox";
import { DueDatePicker } from "./DueDatePicker";
import type { NewCard } from "./schema";

/** What the New card dialog can do. */
export interface NewCardDialogActions {
	/** Creates the Card; rejects when nothing was saved. */
	create: (card: NewCard) => Promise<void>;
	/** Adds a Label to the Board, and resolves with its id. */
	createLabel: (name: string, color: LabelColor) => Promise<string>;
	updateLabel: (
		labelId: string,
		changes: { name?: string; color?: LabelColor },
	) => Promise<void>;
	/** Deletes the Label from the Board for good. */
	deleteLabel: (labelId: string) => Promise<void>;
	/** Closes the dialog. */
	close: () => void;
}

/**
 * Add card's dialog: a new Card's title, description, Labels, due date
 * (on a Board, given `dueDates`) and Column,
 * created together by Create card, or Enter in the title box, which then
 * closes it. The title is required, and the Column starts on `columnId`.
 * Picking Labels only changes the selection; creating one adds it to the
 * Board at once. Cancel or Escape creates nothing; a failed save keeps
 * everything as typed and shows a toast. `onCloseAutoFocus` says where focus
 * goes when it closes.
 */
export function NewCardDialog({
	columnId,
	columns,
	labels = [],
	actions,
	dueDates = false,
	onCloseAutoFocus,
}: {
	/** The Column whose Add card opened it. */
	columnId: string;
	/** The Board's Columns, in order. */
	columns: ReadonlyArray<{ id: string; name: string }>;
	/** The Board's Labels. */
	labels?: ReadonlyArray<LabelView>;
	actions: NewCardDialogActions;
	/** Offers a due date; a Template's Cards have none. */
	dueDates?: boolean;
	onCloseAutoFocus?: (event: Event) => void;
}) {
	const [title, setTitle] = useState("");
	const [description, setDescription] = useState("");
	const [labelIds, setLabelIds] = useState<string[]>([]);
	const [dueOn, setDueAt] = useState<string | null>(null);
	const [column, setColumn] = useState(columnId);
	const [busy, setBusy] = useState(false);
	const titleId = useId();
	const descriptionId = useId();
	const columnSelectId = useId();
	const trimmed = title.trim();
	const canCreate = trimmed && !isDescriptionTooLong(description) && !busy;
	// A picked Label deleted from the Board meanwhile is no longer picked.
	const picked = labelIds.filter((id) =>
		labels.some((label) => label.id === id),
	);

	async function submit(event: FormEvent) {
		event.preventDefault();
		if (!canCreate) return;
		setBusy(true);
		try {
			await actions.create({
				columnId: column,
				title: trimmed,
				description,
				labelIds: picked,
				...(dueOn && { dueOn }),
			});
			actions.close();
		} catch (error) {
			toast.error(failureText(error, "Couldn't create the card. Try again."));
		} finally {
			setBusy(false);
		}
	}

	return (
		// Closing while the Card is being saved would hide a Card that still
		// appears, so it waits for the save.
		<Dialog open onOpenChange={(open) => open || busy || actions.close()}>
			<DialogContent
				className="sm:max-w-lg"
				onCloseAutoFocus={onCloseAutoFocus}
			>
				<form onSubmit={submit} className="grid gap-4">
					<DialogHeader>
						<DialogTitle>New card</DialogTitle>
						<DialogDescription>
							It goes at the bottom of the column.
						</DialogDescription>
					</DialogHeader>
					<div className="grid gap-2">
						<Label htmlFor={titleId}>Title</Label>
						<Input
							id={titleId}
							value={title}
							maxLength={CARD_TITLE_MAX_LENGTH}
							autoComplete="off"
							autoFocus
							onChange={(event) => setTitle(event.target.value)}
						/>
					</div>
					<div className="grid gap-2">
						{/* A label only focuses form fields, and the editor isn't one. */}
						<Label
							id={`${descriptionId}-label`}
							onClick={() => document.getElementById(descriptionId)?.focus()}
						>
							Description
						</Label>
						<DescriptionBox
							id={descriptionId}
							labelledBy={`${descriptionId}-label`}
							value={description}
							onChange={setDescription}
							className="min-h-24"
						/>
					</div>
					<div className="flex min-w-0 flex-wrap items-center gap-2">
						{/* Picking only changes the selection: nothing is saved until
						    Create card. Labels created, changed or deleted here change
						    the Board at once. */}
						<LabelPicker
							labels={labels}
							carried={picked}
							actions={{
								add: async (id) => setLabelIds((ids) => [...ids, id]),
								remove: async (id) =>
									setLabelIds((ids) => ids.filter((other) => other !== id)),
								create: async (name, color) => {
									const id = await actions.createLabel(name, color);
									setLabelIds((ids) => [...ids, id]);
								},
								update: actions.updateLabel,
								delete: actions.deleteLabel,
							}}
						/>
						<LabelChips labels={labels} ids={picked} />
					</div>
					{dueDates && <DueDatePicker dueOn={dueOn} onChange={setDueAt} />}
					<div className="grid gap-2">
						<Label htmlFor={columnSelectId}>Column</Label>
						<select
							id={columnSelectId}
							value={column}
							onChange={(event) => setColumn(event.target.value)}
							// A native select, styled like Input: on a phone it opens
							// the system picker.
							className="h-8 w-full min-w-0 rounded-lg border border-input bg-transparent px-2 text-base outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm dark:bg-input/30"
						>
							{columns.map((option) => (
								<option key={option.id} value={option.id}>
									{option.name}
								</option>
							))}
						</select>
					</div>
					<DialogFooter>
						<DialogClose asChild>
							<Button type="button" variant="outline" disabled={busy}>
								Cancel
							</Button>
						</DialogClose>
						<Button type="submit" disabled={!canCreate}>
							Create card
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
