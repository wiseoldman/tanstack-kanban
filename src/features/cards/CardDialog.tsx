import { EllipsisIcon, LinkIcon, Trash2Icon } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "#/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "#/components/ui/dialog";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu";
import { Input } from "#/components/ui/input";
import { ConfirmDelete } from "#/features/board/ConfirmDelete";
import type { LabelView } from "#/features/labels/LabelChip";
import {
	LabelPicker,
	type LabelPickerActions,
} from "#/features/labels/LabelPicker";

import { ColumnPicker } from "./ColumnPicker";
import { cardLink } from "./card-identifier";
import { CARD_TITLE_MAX_LENGTH } from "./card-text";
import { DescriptionBox, isDescriptionTooLong } from "./DescriptionBox";
import { DueDatePicker } from "./DueDatePicker";
import type { Card, CardChanges } from "./schema";
import { useRoomAboveKeyboard } from "./use-room-above-keyboard";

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
 * One Card, over the board: its title and Markdown description, each saved
 * when the User leaves the box (Enter too, for the title) or closes the
 * dialog, and a side panel with its Column, Labels and due date (on a Board,
 * given `dueDates`), which change as soon as something is picked. Too narrow
 * for both, the panel goes under the description. The ⋯ menu has Copy link
 * (only with a Card identifier) and Delete card, which asks first. A blank
 * title is never saved; the old one comes back. A description that is too long
 * isn't either, and keeps the dialog open so that it isn't lost. The URL opens
 * it, not a button, so `onCloseAutoFocus` says where focus goes when it closes.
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
	const room = useRoomAboveKeyboard();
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
				style={room}
				className="flex max-h-[calc(100dvh-2rem)] flex-col gap-2 sm:max-w-[min(64rem,calc(100%-2rem))]"
				// A Template's Card has no identifier to describe it with.
				{...(!card.identifier && { "aria-describedby": undefined })}
				// Open on the Card itself, not in its title: Radix would focus the
				// title and select it all, so one keypress replaced it (#194).
				onOpenAutoFocus={(event) => {
					event.preventDefault();
					(event.target as HTMLElement).focus();
				}}
				onCloseAutoFocus={onCloseAutoFocus}
			>
				{/* In line with the ⋯ menu and the X. */}
				<DialogHeader className="-mt-2 h-7 shrink-0 justify-center">
					<DialogTitle className="sr-only">{card.title}</DialogTitle>
					{card.identifier && (
						<DialogDescription className="font-mono tabular-nums">
							{card.identifier}
						</DialogDescription>
					)}
				</DialogHeader>
				{/* What scrolls when the Card is taller than the screen: all of it, or
				    side by side the text and the panel each on their own. */}
				<div className="-mx-4 -mb-4 flex min-h-0 flex-col overflow-y-auto md:flex-row md:overflow-hidden">
					<div className="flex min-w-0 flex-col gap-3 px-4 pt-1 pb-4 md:flex-1 md:overflow-y-auto">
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
							// No cap on its height: the dialog scrolls.
							className="max-h-none min-h-24 md:min-h-64"
						/>
					</div>
					<div className="flex flex-col gap-1 border-t p-4 md:w-72 md:shrink-0 md:overflow-y-auto md:border-t-0 md:border-l md:pt-2">
						<Detail name="Column">
							<ColumnPicker
								columnId={card.columnId}
								columns={columns}
								onChange={(id) => id !== card.columnId && actions.moveTo(id)}
								asValue
							/>
						</Detail>
						{labelActions && (
							<Detail name="Labels">
								<LabelPicker
									labels={labels}
									carried={card.labelIds ?? []}
									actions={labelActions}
									asValue
								/>
							</Detail>
						)}
						{dueDates && (
							<Detail name="Due date">
								<DueDatePicker
									dueOn={dueDate.shown}
									onChange={dueDate.save}
									asValue
								/>
							</Detail>
						)}
					</div>
				</div>
				<CardMenu
					title={card.title}
					identifier={card.identifier}
					onDelete={() =>
						void actions
							.delete()
							.catch(() => toast.error("Couldn't delete the card. Try again."))
					}
				/>
			</DialogContent>
		</Dialog>
	);
}

/** A row of the side panel: a name, and the control that shows its value. */
function Detail({ name, children }: { name: string; children: ReactNode }) {
	const id = useId();
	return (
		// biome-ignore lint/a11y/useSemanticElements: a fieldset would bring its own border and layout.
		<div
			role="group"
			aria-labelledby={id}
			className="grid grid-cols-[5rem_minmax(0,1fr)] items-start"
		>
			{/* As tall as a control of one line. */}
			<span id={id} className="text-[0.8rem]/7 text-muted-foreground">
				{name}
			</span>
			<div className="flex min-w-0">{children}</div>
		</div>
	);
}

/** The ⋯ menu, beside the dialog's X: Copy link and Delete card. */
function CardMenu({
	title,
	identifier,
	onDelete,
}: {
	title: string;
	/** Without one there is no link to copy. */
	identifier?: string | null;
	/** Called once the User has confirmed. */
	onDelete: () => void;
}) {
	const [confirming, setConfirming] = useState(false);
	const button = useRef<HTMLButtonElement>(null);
	return (
		<>
			<DropdownMenu>
				<DropdownMenuTrigger asChild>
					<Button
						ref={button}
						variant="ghost"
						size="icon-sm"
						aria-label="Card actions"
						className="absolute top-2 right-10"
					>
						<EllipsisIcon aria-hidden="true" />
					</Button>
				</DropdownMenuTrigger>
				<DropdownMenuContent
					align="end"
					className="w-auto min-w-36"
					onCloseAutoFocus={(event) => {
						// The dialog it opened takes focus instead.
						if (confirming) event.preventDefault();
					}}
				>
					{identifier && (
						<>
							<DropdownMenuItem
								className="pointer-coarse:py-2"
								onSelect={() => void copyLink(identifier)}
							>
								<LinkIcon aria-hidden="true" />
								Copy link
							</DropdownMenuItem>
							<DropdownMenuSeparator />
						</>
					)}
					<DropdownMenuItem
						variant="destructive"
						className="pointer-coarse:py-2"
						onSelect={() => setConfirming(true)}
					>
						<Trash2Icon aria-hidden="true" />
						Delete card
					</DropdownMenuItem>
				</DropdownMenuContent>
			</DropdownMenu>
			<ConfirmDelete
				open={confirming}
				onOpenChange={setConfirming}
				onCloseAutoFocus={(event) => {
					event.preventDefault();
					button.current?.focus();
				}}
				title="Delete this card?"
				description={`“${title}” is deleted for good. This can't be undone.`}
				onConfirm={onDelete}
			/>
		</>
	);
}

/**
 * Copies the link to the Card on this page's Board, by its identifier, and
 * confirms it with a toast.
 */
async function copyLink(identifier: string) {
	try {
		await navigator.clipboard.writeText(
			cardLink(window.location.href, identifier),
		);
		toast.success("Link copied");
	} catch {
		toast.error("Couldn't copy the link. Try again.");
	}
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
