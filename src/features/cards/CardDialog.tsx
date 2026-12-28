import { type MouseEvent, type ReactNode, useRef, useState } from "react";
import { toast } from "sonner";

import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "#/components/ui/dialog";
import type { LabelView } from "#/features/labels/LabelChip";
import type { LabelPickerActions } from "#/features/labels/LabelPicker";

import { AskToLeave, focusEditedComment } from "./AskToLeave";
import {
	CardPanel,
	CardText,
	deleteOrSay,
	type OpenCard,
	type OpenCardActions,
	useCardDraft,
} from "./CardDetails";
import { CardMenu, CardPageLink } from "./CardMenu";
import { useRoomAboveKeyboard } from "./use-room-above-keyboard";

/** What the Card dialog can do with its Card. */
export interface CardActions extends OpenCardActions {
	/** Closes the dialog. */
	close: () => void;
}

/** The changes to posted comments that are still in their boxes. */
export interface CommentEdits {
	/** Whether closing the Card would lose any. */
	hasChanged: () => boolean;
	drop: () => void;
}

/**
 * One Card, over the board: its title and Markdown description, each saved
 * when the User leaves the box (Enter too, for the title) or closes the
 * dialog, and a side panel with its Column, Labels and due date (on a Board,
 * given `dueDates`), which change as soon as something is picked. Too narrow
 * for both, the panel goes under the description. `activity` goes under the
 * description, or last when it is narrow. On a Board, the Card identifier and
 * Open full page in the ⋯ menu are links to the Card's page, which takes the
 * dialog's place. The menu also has Copy link (only on a Board) and Delete
 * card, which asks first. A blank title is never saved; the old one comes
 * back. A description that is too long isn't either, and keeps the dialog open
 * so that it isn't lost. With a changed comment in its box (`commentEdits`),
 * closing asks first, but Back doesn't. The URL opens it, not a button, so `onCloseAutoFocus`
 * says where focus goes when it closes.
 */
export function CardDialog({
	card,
	boardId,
	columns,
	labels = [],
	actions,
	labelActions,
	dueDates = false,
	activity,
	commentEdits,
	onCloseAutoFocus,
}: {
	card: OpenCard;
	/** The Card's Board, for the links to its page; none on a Template. */
	boardId?: string;
	columns: ReadonlyArray<{ id: string; name: string }>;
	/** The Board's Labels. */
	labels?: ReadonlyArray<LabelView>;
	actions: CardActions;
	/** Without them, the dialog offers no label picker. */
	labelActions?: LabelPickerActions;
	/** Offers a due date; a Template's Cards have none. */
	dueDates?: boolean;
	/** The Card's comments and activity; a Template's Cards have none. */
	activity?: ReactNode;
	commentEdits?: CommentEdits;
	onCloseAutoFocus?: (event: Event) => void;
}) {
	const room = useRoomAboveKeyboard();
	const draft = useCardDraft(card, actions.update);

	/** Saves what is in the boxes. Says so, and is false, when it can't. */
	function saveOrSay(): boolean {
		const saved = draft.saveAll();
		if (!saved) {
			toast.error("The description is too long to save. Shorten it first.");
		}
		return saved;
	}

	const content = useRef<HTMLDivElement>(null);
	const pageLink = useRef<HTMLAnchorElement>(null);
	const [asking, setAsking] = useState(false);
	/** What the User was doing when they were asked. */
	const leave = useRef(() => {});

	/** Saves the text. False, saying so or asking, if anything would be lost. */
	function canLeave(then: () => void): boolean {
		if (!saveOrSay()) return false;
		if (!commentEdits?.hasChanged()) return true;
		leave.current = then;
		setAsking(true);
		return false;
	}

	function close() {
		if (canLeave(actions.close)) actions.close();
	}

	/** On a click on a link to the Card's page, which takes this one's place. */
	function openPage(event: MouseEvent) {
		// These open a new tab or window, and leave the dialog as it is.
		if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) {
			return;
		}
		if (!canLeave(() => pageLink.current?.click())) event.preventDefault();
	}

	return (
		<Dialog open onOpenChange={(open) => open || close()}>
			<DialogContent
				ref={content}
				style={room}
				className="flex max-h-[calc(100dvh-2rem)] flex-col gap-2 sm:max-w-[min(64rem,calc(100%-2rem))]"
				// A Template's Card has no identifier to describe it with.
				{...(!(card.identifier && boardId) && {
					"aria-describedby": undefined,
				})}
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
					{card.identifier && boardId && (
						<DialogDescription
							asChild
							// Taller and wider to a finger than it looks, up to the
							// title below it.
							className="relative self-start rounded-sm font-mono tabular-nums underline-offset-4 outline-none hover:underline focus-visible:underline focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:after:absolute pointer-coarse:after:-inset-3"
						>
							<CardPageLink
								ref={pageLink}
								boardId={boardId}
								identifier={card.identifier}
								onClick={openPage}
							>
								{card.identifier}
							</CardPageLink>
						</DialogDescription>
					)}
				</DialogHeader>
				{/* What scrolls when the Card is taller than the screen: all of it, or
				    side by side the text and the activity, while the panel stays. */}
				<div className="-mx-4 -mb-4 grid min-h-0 grid-cols-[minmax(0,1fr)] overflow-y-auto md:grid-cols-[minmax(0,1fr)_18rem] md:grid-rows-[auto_1fr]">
					<div className="flex min-w-0 flex-col gap-3 px-4 pt-1 pb-4">
						<CardText
							draft={draft}
							// No cap on its height: the dialog scrolls.
							descriptionClassName="max-h-none min-h-24 md:min-h-64"
						/>
					</div>
					<div className="border-t md:row-span-2 md:border-t-0 md:border-l">
						{/* Scrolls by itself when it is taller than the dialog can be:
						    the screen without the margins and the top row. */}
						<div className="flex flex-col gap-1 p-4 md:sticky md:top-0 md:max-h-[calc(100dvh-4.75rem)] md:overflow-y-auto md:pt-2">
							<CardPanel
								card={card}
								columns={columns}
								labels={labels}
								actions={actions}
								labelActions={labelActions}
								dueDate={draft.dueDate}
								dueDates={dueDates}
							/>
						</div>
					</div>
					{activity && (
						<div className="min-w-0 border-t py-4 max-md:px-4 md:mx-4">
							{activity}
						</div>
					)}
				</div>
				<CardMenu
					title={card.title}
					identifier={card.identifier}
					boardId={boardId}
					onOpenPage={openPage}
					onDelete={() => deleteOrSay(actions)}
					className="absolute top-2 right-10"
				/>
				<AskToLeave
					open={asking}
					description={false}
					comment
					onStay={() => setAsking(false)}
					onLeave={() => {
						commentEdits?.drop();
						leave.current();
					}}
					onCloseAutoFocus={(event) =>
						focusEditedComment(event, content.current)
					}
				/>
			</DialogContent>
		</Dialog>
	);
}
