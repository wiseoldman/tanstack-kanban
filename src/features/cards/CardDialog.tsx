import { ArrowRightIcon, Trash2Icon } from "lucide-react";
import { type FormEvent, useEffect, useRef, useState } from "react";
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
import { Textarea } from "#/components/ui/textarea";
import { ConfirmDelete } from "#/features/board/ConfirmDelete";

import {
	CARD_DESCRIPTION_MAX_LENGTH,
	CARD_TITLE_MAX_LENGTH,
} from "./card-text";
import type { Card } from "./schema";

/** What the Card dialog can do with its Card. */
export interface CardActions {
	/** Saves a new title, description or both; rejects when it isn't saved. */
	update: (changes: { title?: string; description?: string }) => Promise<void>;
	/** Moves the Card to the bottom of another Column. */
	moveTo: (columnId: string) => void;
	/** Deletes the Card for good; rejects when it isn't deleted. */
	delete: () => Promise<void>;
	/** Closes the dialog. */
	close: () => void;
}

/**
 * One Card, over the board: its title and plain-text description, each
 * saved when the User leaves the box (Enter too, for the title), Move to
 * another Column, and Delete after confirming. A blank title is never saved;
 * the old one comes back.
 */
export function CardDialog({
	card,
	columns,
	actions,
}: {
	card: Pick<Card, "id" | "columnId" | "title" | "description">;
	columns: ReadonlyArray<{ id: string; name: string }>;
	actions: CardActions;
}) {
	const column = columns.find((c) => c.id === card.columnId);

	return (
		<Dialog open onOpenChange={(open) => open || actions.close()}>
			<DialogContent className="sm:max-w-lg">
				<DialogHeader>
					<DialogTitle className="sr-only">{card.title}</DialogTitle>
					<DialogDescription>In {column?.name ?? "a column"}</DialogDescription>
				</DialogHeader>
				<TitleField card={card} onSave={actions.update} />
				<DescriptionField card={card} onSave={actions.update} />
				<DialogFooter className="sm:justify-between">
					<MoveTo
						columnId={card.columnId}
						columns={columns}
						onMove={actions.moveTo}
					/>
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
							<Button variant="outline">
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

type Save = CardActions["update"];

/** A draft of `saved` that follows it when it changes on the server. */
function useDraft(saved: string) {
	const [draft, setDraft] = useState(saved);
	/** The last value saved or loaded, so a value is never saved twice. */
	const last = useRef(saved);
	useEffect(() => {
		last.current = saved;
		setDraft(saved);
	}, [saved]);
	return { draft, setDraft, last };
}

function TitleField({
	card,
	onSave,
}: {
	card: Pick<Card, "title">;
	onSave: Save;
}) {
	const { draft, setDraft, last } = useDraft(card.title);

	async function commit(event?: FormEvent) {
		event?.preventDefault();
		const title = draft.trim();
		if (!title) {
			setDraft(last.current);
			return;
		}
		if (title === last.current) return;
		const previous = last.current;
		last.current = title;
		try {
			await onSave({ title });
		} catch {
			last.current = previous;
			toast.error("Couldn't save the title. Try again.");
		}
	}

	return (
		<form onSubmit={(event) => void commit(event)}>
			<Input
				aria-label="Title"
				value={draft}
				maxLength={CARD_TITLE_MAX_LENGTH}
				autoComplete="off"
				onChange={(event) => setDraft(event.target.value)}
				onBlur={() => void commit()}
				className="h-auto px-2 py-1 font-semibold text-lg md:text-lg"
			/>
		</form>
	);
}

function DescriptionField({
	card,
	onSave,
}: {
	card: Pick<Card, "description">;
	onSave: Save;
}) {
	const { draft, setDraft, last } = useDraft(card.description);

	async function commit() {
		if (draft === last.current) return;
		const previous = last.current;
		last.current = draft;
		try {
			await onSave({ description: draft });
		} catch {
			last.current = previous;
			toast.error("Couldn't save the description. Try again.");
		}
	}

	return (
		<Textarea
			aria-label="Description"
			placeholder="Add a description…"
			value={draft}
			maxLength={CARD_DESCRIPTION_MAX_LENGTH}
			onChange={(event) => setDraft(event.target.value)}
			onBlur={() => void commit()}
			className="min-h-32"
		/>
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
