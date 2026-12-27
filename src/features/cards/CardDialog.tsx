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

import {
	CardPanel,
	CardText,
	deleteOrSay,
	type OpenCard,
	type OpenCardActions,
	useCardDraft,
} from "./CardDetails";
import { CardMenu } from "./CardMenu";
import { useRoomAboveKeyboard } from "./use-room-above-keyboard";

/** What the Card dialog can do with its Card. */
export interface CardActions extends OpenCardActions {
	/** Closes the dialog. */
	close: () => void;
}

/**
 * One Card, over the board: its title and Markdown description, each saved
 * when the User leaves the box (Enter too, for the title) or closes the
 * dialog, and a side panel with its Column, Labels and due date (on a Board,
 * given `dueDates`), which change as soon as something is picked. Too narrow
 * for both, the panel goes under the description. The ⋯ menu has Copy link
 * (only on a Board) and Delete card, which asks first. A blank
 * title is never saved; the old one comes back. A description that is too long
 * isn't either, and keeps the dialog open so that it isn't lost. The URL opens
 * it, not a button, so `onCloseAutoFocus` says where focus goes when it closes.
 */
export function CardDialog({
	card,
	boardId,
	columns,
	labels = [],
	actions,
	labelActions,
	dueDates = false,
	onCloseAutoFocus,
}: {
	card: OpenCard;
	/** The Card's Board, for Copy link; none on a Template. */
	boardId?: string;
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
	const draft = useCardDraft(card, actions.update);

	function close() {
		if (draft.saveAll()) actions.close();
		else {
			toast.error("The description is too long to save. Shorten it first.");
		}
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
						<CardText
							draft={draft}
							// No cap on its height: the dialog scrolls.
							descriptionClassName="max-h-none min-h-24 md:min-h-64"
						/>
					</div>
					<div className="flex flex-col gap-1 border-t p-4 md:w-72 md:shrink-0 md:overflow-y-auto md:border-t-0 md:border-l md:pt-2">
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
				<CardMenu
					title={card.title}
					identifier={card.identifier}
					boardId={boardId}
					onDelete={() => deleteOrSay(actions)}
					className="absolute top-2 right-10"
				/>
			</DialogContent>
		</Dialog>
	);
}
