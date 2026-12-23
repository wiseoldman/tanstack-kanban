import { ArrowRightIcon, LinkIcon, Trash2Icon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "#/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "#/components/ui/dialog";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuLabel,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu";
import { Input } from "#/components/ui/input";
import { ConfirmDelete } from "#/features/board/ConfirmDelete";
import { LabelChips, type LabelView } from "#/features/labels/LabelChip";
import {
	LabelPicker,
	type LabelPickerActions,
} from "#/features/labels/LabelPicker";

import { cardLink } from "./card-identifier";
import { CARD_TITLE_MAX_LENGTH } from "./card-text";
import { DescriptionBox, isDescriptionTooLong } from "./DescriptionBox";
import { DueDatePicker } from "./DueDatePicker";
import type { Card, CardChanges } from "./schema";

/** What the Card dialog can do with its Card. */
export interface CardActions {
	/** Saves a new title, description or due date; rejects when it isn't saved. */
	update: (changes: CardChanges) => Promise<void>;
	/** Moves the Card to the bottom of another Column. */
	moveTo: (columnId: string) => void;
	/** Deletes the Card for good; rejects when it isn't deleted. */
	delete: () => Promise<void>;
	/** Closes the dialog. */
	close: () => void;
}

/**
 * One Card, over the board: its Card identifier and Column, its title and
 * Markdown description, each saved when the User leaves the box (Enter
 * too, for the title) or closes the dialog, its Labels as chips with Labels
 * to add, remove or create them, its due date (on a Board, given
 * `dueDates`), which saves as soon as it is picked, Move to another Column, Copy link (only
 * with an identifier), and Delete after confirming. A blank title is never
 * saved; the old one comes back. A description that is too long isn't either,
 * and keeps the dialog open so that it isn't lost. The URL opens it, not a button, so
 * `onCloseAutoFocus` says where focus goes when it closes.
 */
export function CardDialog({
	card,
	columns,
	labels = [],
	actions,
	labelActions,
	dueDates = false,
	onCloseAutoFocus,
}: {
	card: Pick<Card, "id" | "columnId" | "title" | "description"> & {
		/** The ids of the Labels it carries. */
		labelIds?: ReadonlyArray<string>;
		/** Its Card identifier, like `MAL-12`; none on a Template. */
		identifier?: string | null;
		dueOn?: string | null;
	};
	columns: ReadonlyArray<{ id: string; name: string }>;
	/** The Board's Labels. */
	labels?: ReadonlyArray<LabelView>;
	actions: CardActions;
	/** Without them, the dialog offers no label picker. */
	labelActions?: LabelPickerActions;
	/** Offers a due date; a Template's Cards have none. */
	dueDates?: boolean;
	onCloseAutoFocus?: (event: Event) => void;
}) {
	const labelIds = card.labelIds ?? [];
	const column = columns.find((c) => c.id === card.columnId);
	const title = useSavedField({
		saved: card.title,
		clean: (draft) => draft.trim() || null,
		save: (value) => actions.update({ title: value }),
		failure: "Couldn't save the title. Try again.",
	});
	const description = useSavedField({
		saved: card.description,
		clean: (draft) => draft,
		save: (value) => actions.update({ description: value }),
		failure: "Couldn't save the description. Try again.",
	});

	const dueDate = useSavedDueDate(card.dueOn ?? null, (dueOn) =>
		actions.update({ dueOn }),
	);

	const tooLong = isDescriptionTooLong(description.draft);
	function commitDescription() {
		if (!tooLong) void description.commit();
	}

	/** Closing unmounts the boxes without a blur: save what's in them first. */
	function close() {
		void title.commit();
		if (tooLong) {
			toast.error("The description is too long to save. Shorten it first.");
			return;
		}
		commitDescription();
		actions.close();
	}

	return (
		<Dialog open onOpenChange={(open) => open || close()}>
			<DialogContent
				className="sm:max-w-lg"
				// Open on the Card itself, not in its title: Radix would focus the
				// title and select it all, so one keypress replaced it (#194).
				onOpenAutoFocus={(event) => {
					event.preventDefault();
					(event.target as HTMLElement).focus();
				}}
				onCloseAutoFocus={onCloseAutoFocus}
			>
				<DialogHeader>
					<DialogTitle className="sr-only">{card.title}</DialogTitle>
					<DialogDescription>
						{card.identifier && (
							<>
								<span className="font-mono tabular-nums">
									{card.identifier}
								</span>
								<span aria-hidden="true"> · </span>
							</>
						)}
						<span>In {column?.name ?? "a column"}</span>
					</DialogDescription>
				</DialogHeader>
				<form
					onSubmit={(event) => {
						event.preventDefault();
						void title.commit();
					}}
				>
					<Input
						aria-label="Title"
						value={title.draft}
						maxLength={CARD_TITLE_MAX_LENGTH}
						autoComplete="off"
						onChange={(event) => title.setDraft(event.target.value)}
						onBlur={() => void title.commit()}
						// The Card's heading, editable in place: a border only on hover
						// and focus, and the text lined up with the dialog's (#194).
						className="-mx-2 h-auto w-[calc(100%+1rem)] border-transparent px-2 py-1 font-semibold text-xl tracking-tight hover:border-input md:text-xl dark:bg-transparent"
					/>
				</form>
				<DescriptionBox
					label="Description"
					value={description.draft}
					onChange={description.setDraft}
					onBlur={commitDescription}
					className="min-h-32"
				/>
				{labelActions && (
					<div className="flex min-w-0 flex-wrap items-center gap-2">
						<LabelPicker
							labels={labels}
							carried={labelIds}
							actions={labelActions}
						/>
						<LabelChips labels={labels} ids={labelIds} />
					</div>
				)}
				{dueDates && (
					<DueDatePicker dueOn={dueDate.shown} onChange={dueDate.save} />
				)}
				{/* Phones stack Move to, Copy link, then Delete card, not reversed (#194). */}
				<DialogFooter className="flex-col sm:justify-between">
					<div className="flex flex-col gap-2 sm:flex-row">
						<MoveTo
							columnId={card.columnId}
							columns={columns}
							onMove={actions.moveTo}
						/>
						{card.identifier && <CopyLink identifier={card.identifier} />}
					</div>
					<ConfirmDelete
						title="Delete this card?"
						description={`“${card.title}” is deleted for good. This can't be undone.`}
						onConfirm={() =>
							void actions
								.delete()
								.catch(() =>
									toast.error("Couldn't delete the card. Try again."),
								)
						}
						trigger={
							<Button variant="destructive">
								<Trash2Icon aria-hidden="true" />
								Delete card
							</Button>
						}
					/>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}

/**
 * A draft of a saved text that follows it when it changes on the server,
 * unless the User has changed the draft: then the draft stays, and wins when
 * it is saved. `commit` saves the draft as `clean` makes it, unless that is
 * what was last saved or loaded; `clean` returns null for a draft that can't
 * be saved, and the saved text comes back.
 */
function useSavedField({
	saved,
	clean,
	save,
	failure,
}: {
	saved: string;
	clean: (draft: string) => string | null;
	save: (value: string) => Promise<void>;
	/** The toast when a save fails. */
	failure: string;
}) {
	const [draft, setDraft] = useState(saved);
	/** The last text loaded, or handed to a save since. */
	const last = useRef(saved);
	/** The last text loaded. */
	const loaded = useRef(saved);
	const saving = useRef(0);
	useEffect(() => {
		loaded.current = saved;
		// While a save is under way this can be the text from before it.
		if (saving.current > 0) return;
		const before = last.current;
		last.current = saved;
		setDraft((current) => (current === before ? saved : current));
	}, [saved]);

	async function commit() {
		const value = clean(draft);
		if (value === null) {
			setDraft(last.current);
			return;
		}
		// As it will come back from the server, so it doesn't count as changed.
		setDraft(value);
		if (value === last.current) return;
		last.current = value;
		saving.current++;
		try {
			await save(value);
		} catch {
			last.current = loaded.current;
			toast.error(failure);
		} finally {
			saving.current--;
		}
	}

	return { draft, setDraft, commit };
}

/**
 * The Card's due date in the dialog: a picked one shows at once, and the
 * saved one comes back with a toast if the save fails. Changes save one after
 * another, so quick ones can't reach the server out of order.
 */
function useSavedDueDate(
	saved: string | null,
	update: (dueOn: string | null) => Promise<void>,
) {
	const [unsaved, setUnsaved] = useState<{ dueOn: string | null } | null>(null);
	const lastSave = useRef(Promise.resolve());
	const saving = useRef(0);
	const shown = unsaved ? unsaved.dueOn : saved;

	// A saved change stays on show until the refreshed Card arrives, which can
	// be a moment after `update` resolves: the old date would flash otherwise.
	// biome-ignore lint/correctness/useExhaustiveDependencies: runs when the saved date changes, whatever it is.
	useEffect(() => {
		if (saving.current === 0) setUnsaved(null);
	}, [saved]);

	function save(dueOn: string | null) {
		if (dueOn === shown) return;
		const change = { dueOn };
		setUnsaved(change);
		saving.current++;
		lastSave.current = lastSave.current
			.then(() => update(dueOn))
			.catch(() => {
				toast.error("Couldn't save the due date. Try again.");
				// Unless a later change is on show by now.
				setUnsaved((current) => (current === change ? null : current));
			})
			.finally(() => {
				saving.current--;
			});
	}

	return { shown, save };
}

/**
 * Copies the link to the Card on this page's Board, by its identifier, and
 * confirms it with a toast.
 */
function CopyLink({ identifier }: { identifier: string }) {
	async function copy() {
		try {
			await navigator.clipboard.writeText(
				cardLink(window.location.href, identifier),
			);
			toast.success("Link copied");
		} catch {
			toast.error("Couldn't copy the link. Try again.");
		}
	}

	return (
		<Button variant="outline" onClick={() => void copy()}>
			<LinkIcon aria-hidden="true" />
			Copy link
		</Button>
	);
}

/** Lists the Board's Columns; picking another moves the Card to its bottom. */
function MoveTo({
	columnId,
	columns,
	onMove,
}: {
	columnId: string;
	columns: ReadonlyArray<{ id: string; name: string }>;
	onMove: (columnId: string) => void;
}) {
	return (
		<DropdownMenu>
			<DropdownMenuTrigger asChild>
				<Button variant="outline">
					<ArrowRightIcon aria-hidden="true" />
					Move to
				</Button>
			</DropdownMenuTrigger>
			<DropdownMenuContent align="start">
				<DropdownMenuLabel>Move to the bottom of</DropdownMenuLabel>
				<DropdownMenuRadioGroup
					value={columnId}
					onValueChange={(id) => id !== columnId && onMove(id)}
				>
					{columns.map((column) => (
						<DropdownMenuRadioItem key={column.id} value={column.id}>
							{column.name}
						</DropdownMenuRadioItem>
					))}
				</DropdownMenuRadioGroup>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
