import { type FormEvent, useState } from "react";
import { toast } from "sonner";

import { Button } from "#/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogFooter,
	DialogTitle,
} from "#/components/ui/dialog";
import { Input } from "#/components/ui/input";
import { failureText } from "#/features/board/limits";
import { LabelChips, type LabelView } from "#/features/labels/LabelChip";
import { LabelPicker } from "#/features/labels/LabelPicker";
import type { LabelColor } from "#/features/labels/label-text";

import { ColumnPicker } from "./ColumnPicker";
import { CARD_TITLE_MAX_LENGTH } from "./card-text";
import { DescriptionBox, isDescriptionTooLong } from "./DescriptionBox";
import { DueDatePicker } from "./DueDatePicker";
import type { NewCard } from "./schema";
import { useRoomAboveKeyboard } from "./use-room-above-keyboard";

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
 * Add card's dialog: a new Card's title and description, as plain text to type
 * over, then its Column, Labels and due date (on a Board, given `dueDates`) in
 * one row of small buttons. Create card, or Enter in the title, creates it all
 * together and closes the dialog. The title is required, and the Column starts on `columnId`.
 * Picking Labels only changes the selection; creating one adds it to the
 * Board at once. The X, Escape or a click outside creates nothing; a failed save keeps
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
	const room = useRoomAboveKeyboard();
	const trimmed = title.trim();
	// The picked Column can be deleted from the Board meanwhile.
	const hasColumn = columns.some(({ id }) => id === column);
	const canCreate =
		trimmed && hasColumn && !isDescriptionTooLong(description) && !busy;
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
				// The fields say enough: there is no description to point at.
				aria-describedby={undefined}
				style={room}
				className="flex max-h-[calc(100dvh-2rem)] flex-col sm:max-w-lg"
				onCloseAutoFocus={onCloseAutoFocus}
			>
				<DialogTitle className="sr-only">New card</DialogTitle>
				<form onSubmit={submit} className="flex min-h-0 flex-col gap-4">
					<Input
						aria-label="Title"
						placeholder="Card title"
						value={title}
						maxLength={CARD_TITLE_MAX_LENGTH}
						autoComplete="off"
						autoFocus
						onChange={(event) => setTitle(event.target.value)}
						// Text on the dialog, not a box, and clear of the dialog's X.
						className="h-auto shrink-0 rounded-none border-0 py-0 pr-8 pl-0 font-semibold text-xl tracking-tight focus-visible:ring-0 md:text-xl dark:bg-transparent"
					/>
					{/* Scrolls when the dialog is taller than the screen, so that the
					    title and Create card stay on it. The padding leaves room for
					    the buttons' focus rings. */}
					<div className="-mx-4 -my-1 flex min-h-0 flex-col gap-4 overflow-y-auto px-4 py-1">
						<DescriptionBox
							label="Description"
							value={description}
							onChange={setDescription}
							borderless
							className="min-h-24"
						/>
						<div className="flex min-w-0 flex-wrap items-center gap-2">
							<ColumnPicker
								columnId={column}
								columns={columns}
								onChange={setColumn}
							/>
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
							{/* Each chip wraps on its own, among the buttons. */}
							<LabelChips labels={labels} ids={picked} className="contents" />
							{dueDates && (
								<DueDatePicker dueOn={dueOn} onChange={setDueAt} size="sm" />
							)}
						</div>
					</div>
					<DialogFooter className="shrink-0">
						<Button type="submit" disabled={!canCreate}>
							Create card
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
