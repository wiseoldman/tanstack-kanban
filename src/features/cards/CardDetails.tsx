import { type ReactNode, useId } from "react";
import { toast } from "sonner";

import { Input } from "#/components/ui/input";
import type { LabelView } from "#/features/labels/LabelChip";
import {
	LabelPicker,
	type LabelPickerActions,
} from "#/features/labels/LabelPicker";

import { ColumnPicker } from "./ColumnPicker";
import { CARD_TITLE_MAX_LENGTH } from "./card-text";
import { DescriptionBox, isDescriptionTooLong } from "./DescriptionBox";
import { DueDatePicker } from "./DueDatePicker";
import type { Card, CardChanges } from "./schema";
import { useSavedDueDate, useSavedField } from "./use-saved-field";

// A Card opened to read and edit, shared by the Card dialog and the Card's
// page: its text, its side panel, and what of it isn't saved yet. Each lays
// the two parts out itself.

/** A Card, as its dialog and its page show it. */
export type OpenCard = Pick<
	Card,
	"id" | "columnId" | "title" | "description"
> & {
	/** The ids of the Labels it carries. */
	labelIds?: ReadonlyArray<string>;
	/** Its Card identifier, like `MAL-12`; none on a Template. */
	identifier?: string | null;
	dueOn?: string | null;
};

/** What can be done with an open Card. */
export interface OpenCardActions {
	/** Saves a new title, description or due date; rejects when it isn't saved. */
	update: (changes: CardChanges) => Promise<void>;
	/** Moves the Card to the bottom of another Column. */
	moveTo: (columnId: string) => void;
	/** Deletes the Card for good; rejects when it isn't deleted. */
	delete: () => Promise<void>;
}

/** Deletes the Card, and says so when it can't be. */
export function deleteOrSay(actions: OpenCardActions): void {
	actions
		.delete()
		.catch(() => toast.error("Couldn't delete the card. Try again."));
}

export type CardDraft = ReturnType<typeof useCardDraft>;

/** The open Card's text as the User has it, saved or not, and its due date. */
export function useCardDraft(
	card: OpenCard,
	update: OpenCardActions["update"],
) {
	const title = useSavedField({
		saved: card.title,
		clean: (draft) => draft.trim() || null,
		save: (value) => update({ title: value }),
		failure: "Couldn't save the title. Try again.",
	});
	const description = useSavedField({
		saved: card.description,
		clean: (draft) => draft,
		save: (value) => update({ description: value }),
		failure: "Couldn't save the description. Try again.",
	});
	const dueDate = useSavedDueDate(card.dueOn ?? null, (dueOn) =>
		update({ dueOn }),
	);

	const tooLong = isDescriptionTooLong(description.draft);
	function commitDescription() {
		if (!tooLong) void description.commit();
	}

	return {
		title,
		description: { ...description, commit: commitDescription },
		dueDate,
		/**
		 * Call before the boxes go away, which unmounts them without a blur:
		 * saves what is in them. False when the description is too long to
		 * save, and would be lost.
		 */
		saveAll(): boolean {
			void title.commit();
			commitDescription();
			return !tooLong;
		},
		/** Whether any text would be lost by closing the tab now. */
		hasUnsaved: () => title.isUnsaved() || description.isUnsaved(),
	};
}

/** The Card's title and Markdown description, each saved on leaving its box. */
export function CardText({
	draft: { title, description },
	descriptionClassName,
	surfaceClassName,
}: {
	draft: CardDraft;
	/** For its height. */
	descriptionClassName: string;
	/** The background it is on, a dialog's unless given. */
	surfaceClassName?: string;
}) {
	return (
		<>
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
					// The Card's heading, editable in place (#194): text with a caret,
					// like the other names (#351), filled only under the pointer. The
					// text lines up with what is around it.
					className="-mx-2 h-auto w-[calc(100%+1rem)] border-transparent px-2 py-1 font-semibold text-xl tracking-tight hover:bg-muted focus:bg-transparent focus-visible:border-transparent focus-visible:ring-0 md:text-xl dark:bg-transparent dark:hover:bg-muted dark:focus:bg-transparent"
				/>
			</form>
			<DescriptionBox
				label="Description"
				value={description.draft}
				onChange={description.setDraft}
				onBlur={description.commit}
				className={descriptionClassName}
				surfaceClassName={surfaceClassName}
			/>
		</>
	);
}

/**
 * The side panel's rows: the Card's Column, its Labels (given `labelActions`)
 * and its due date (given `dueDates`), which change as soon as something is
 * picked.
 */
export function CardPanel({
	card,
	columns,
	labels = [],
	actions,
	labelActions,
	dueDate,
	dueDates = false,
}: {
	card: OpenCard;
	columns: ReadonlyArray<{ id: string; name: string }>;
	/** The Board's Labels. */
	labels?: ReadonlyArray<LabelView>;
	actions: Pick<OpenCardActions, "moveTo">;
	labelActions?: LabelPickerActions;
	dueDate: CardDraft["dueDate"];
	dueDates?: boolean;
}) {
	return (
		<>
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
		</>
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
