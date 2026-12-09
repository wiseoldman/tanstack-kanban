import { PlusIcon } from "lucide-react";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";

import { Button } from "#/components/ui/button";
import { Input } from "#/components/ui/input";

import { CARD_TITLE_MAX_LENGTH } from "./card-text";

/**
 * Add card, at the bottom of a Column: a button that opens a title box.
 * Enter adds the Card and clears the box for the next one; Escape, or
 * leaving the box empty, closes it.
 */
export function AddCard({
	onAdd,
}: {
	onAdd: (title: string) => Promise<void>;
}) {
	const [open, setOpen] = useState(false);
	const [title, setTitle] = useState("");
	const [busy, setBusy] = useState(false);

	async function submit(event: FormEvent) {
		event.preventDefault();
		const trimmed = title.trim();
		if (!trimmed || busy) return;
		setBusy(true);
		try {
			await onAdd(trimmed);
			setTitle("");
		} catch {
			toast.error("Couldn't add the card. Try again.");
		} finally {
			setBusy(false);
		}
	}

	if (!open) {
		return (
			<Button
				variant="ghost"
				className="w-full justify-start text-muted-foreground"
				onClick={() => setOpen(true)}
			>
				<PlusIcon aria-hidden="true" />
				Add card
			</Button>
		);
	}

	return (
		<form onSubmit={submit}>
			<Input
				aria-label="Card title"
				placeholder="Card title"
				value={title}
				maxLength={CARD_TITLE_MAX_LENGTH}
				readOnly={busy}
				autoComplete="off"
				autoFocus
				onChange={(event) => setTitle(event.target.value)}
				onKeyDown={(event) => {
					if (event.key === "Escape") setOpen(false);
				}}
				onBlur={() => {
					if (!title.trim() && !busy) setOpen(false);
				}}
			/>
		</form>
	);
}
