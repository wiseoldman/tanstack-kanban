import { Link, useBlocker } from "@tanstack/react-router";
import { ArrowLeftIcon } from "lucide-react";
import { type ReactNode, useRef } from "react";

import { SIGN_IN_PATH } from "#/features/auth/guard";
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
import { CardMenu } from "./CardMenu";
import { isDescriptionTooLong } from "./DescriptionBox";

/** The Board to go back to. */
interface BoardRef {
	id: string;
	name: string;
}

/** The width and padding of the Card's page, found or not. */
const PAGE = "mx-auto w-full max-w-5xl px-4 py-6 md:px-8 md:py-8";

/**
 * One Card on a page of its own, `/boards/<id>/cards/MAL-12`: a link back to
 * its Board, the Card identifier and the ⋯ menu, over the same text and side
 * panel as the Card dialog, which save the same way, and its `activity`: its
 * comments and what happened to it.
 *
 * Leaving the page saves what is still in the boxes. A description that is
 * too long to save asks first, as does a posted comment that was changed and
 * isn't saved. So does the browser when the tab closes or reloads over any of
 * those, a title that isn't saved, or a comment that isn't posted. Leaving the
 * page otherwise keeps that last one.
 */
export function CardPage({
	board,
	card,
	columns,
	labels,
	actions,
	labelActions,
	activity,
	hasUnposted,
	hasChangedComment,
}: {
	board: BoardRef;
	card: OpenCard & { identifier: string };
	columns: ReadonlyArray<{ id: string; name: string }>;
	/** The Board's Labels. */
	labels: ReadonlyArray<LabelView>;
	/** `delete` also leaves the page, past the question about unsaved text. */
	actions: OpenCardActions;
	labelActions: LabelPickerActions;
	/** The Card's comments and activity. */
	activity: ReactNode;
	/** Whether a comment on it would be lost by closing the tab now. */
	hasUnposted: () => boolean;
	/** Whether a posted one was changed, and leaving the page loses that. */
	hasChangedComment: () => boolean;
}) {
	const draft = useCardDraft(card, actions.update);
	const page = useRef<HTMLDivElement>(null);
	const isTooLong = isDescriptionTooLong(draft.description.draft);
	const leaving = useBlocker({
		// Signing out has already ended the session by now, so staying couldn't
		// save anything, and would keep the User's data on screen.
		shouldBlockFn: ({ next }) => {
			if (next.pathname === SIGN_IN_PATH) return false;
			const saved = draft.saveAll();
			return !saved || hasChangedComment();
		},
		enableBeforeUnload: () =>
			draft.hasUnsaved() || hasUnposted() || hasChangedComment(),
		withResolver: true,
	});

	return (
		<div ref={page} className={PAGE}>
			<header className="flex items-center gap-3">
				<BoardLink board={board} />
				<p className="shrink-0 font-mono text-muted-foreground text-sm tabular-nums">
					{card.identifier}
				</p>
				<CardMenu
					title={card.title}
					identifier={card.identifier}
					boardId={board.id}
					onDelete={() => deleteOrSay(actions)}
					className="ml-auto shrink-0"
				/>
			</header>
			{/* The title on screen is a text box, which is no heading. */}
			<h1 className="sr-only">{card.title}</h1>
			<div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-6 md:grid-cols-[minmax(0,1fr)_18rem] md:grid-rows-[auto_1fr]">
				<div className="flex min-w-0 flex-col gap-3">
					<CardText
						draft={draft}
						// No cap on its height: the page scrolls.
						descriptionClassName="max-h-none min-h-24 md:min-h-64"
						surfaceClassName="bg-background"
					/>
				</div>
				<div className="flex flex-col gap-1 border-t pt-4 md:row-span-2 md:border-t-0 md:border-l md:pt-1 md:pl-4">
					<CardPanel
						card={card}
						columns={columns}
						labels={labels}
						actions={actions}
						labelActions={labelActions}
						dueDate={draft.dueDate}
						dueDates
					/>
				</div>
				<div className="min-w-0 border-t pt-4">{activity}</div>
			</div>
			<AskToLeave
				open={leaving.status === "blocked"}
				description={isTooLong}
				comment={hasChangedComment()}
				onStay={() => leaving.reset?.()}
				onLeave={() => leaving.proceed?.()}
				onCloseAutoFocus={(event) => {
					if (!isTooLong) return focusEditedComment(event, page.current);
					// Back to what needs shortening; a button didn't open this.
					event.preventDefault();
					page.current
						?.querySelector<HTMLElement>('[aria-label="Description"]')
						?.focus();
				}}
			/>
		</div>
	);
}

/** Goes back to the Board; a long name is cut short. */
function BoardLink({ board }: { board: BoardRef }) {
	return (
		<Link
			to="/boards/$boardId"
			params={{ boardId: board.id }}
			className="flex min-w-0 items-center gap-1.5 rounded-md py-1 text-sm underline-offset-4 hover:underline"
		>
			<ArrowLeftIcon aria-hidden="true" className="size-4 shrink-0" />
			<span className="truncate">{board.name}</span>
		</Link>
	);
}

/** No Card on the User's Board has the identifier in the address. */
export function CardNotFound({ board }: { board: BoardRef }) {
	return (
		<div className={PAGE}>
			<BoardLink board={board} />
			<h1 className="mt-4 font-bold text-3xl tracking-tight md:text-4xl">
				Card not found
			</h1>
			<p className="mt-4 text-muted-foreground">
				This board has no card with that identifier. It may have been deleted,
				or the board's key may have changed.
			</p>
		</div>
	);
}
