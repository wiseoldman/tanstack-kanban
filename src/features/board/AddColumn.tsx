import { PlusIcon } from "lucide-react";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";

import { Button } from "#/components/ui/button";
import { Input } from "#/components/ui/input";

import { COLUMN_NAME_MAX_LENGTH } from "./board-name";

/**
 * Add column, at the end of the Board: a button that opens a name box. Enter
 * adds the Column and clears the box for the next one; Escape, or leaving
 * the box empty, closes it.
 */
export function AddColumn({
	onAdd,
}: {
	onAdd: (name: string) => Promise<void>;
}) {
	const [open, setOpen] = useState(false);
	const [name, setName] = useState("");
	const [busy, setBusy] = useState(false);

	async function submit(event: FormEvent) {
		event.preventDefault();
		const trimmed = name.trim();
		if (!trimmed || busy) return;
		setBusy(true);
		try {
			await onAdd(trimmed);
			setName("");
		} catch {
			toast.error("Couldn't add the column. Try again.");
		} finally {
			setBusy(false);
		}
	}

	if (!open) {
		return (
			<Button
				variant="outline"
				className="w-64 shrink-0 md:w-72"
				onClick={() => setOpen(true)}
			>
				<PlusIcon aria-hidden="true" />
				Add column
			</Button>
		);
	}

	return (
		<form onSubmit={submit} className="w-64 shrink-0 md:w-72">
			<Input
				aria-label="Column name"
				placeholder="Column name"
				value={name}
				maxLength={COLUMN_NAME_MAX_LENGTH}
				readOnly={busy}
				autoComplete="off"
				autoFocus
				onChange={(event) => setName(event.target.value)}
				onKeyDown={(event) => {
					if (event.key === "Escape") setOpen(false);
				}}
				onBlur={() => {
					if (!name.trim() && !busy) setOpen(false);
				}}
			/>
		</form>
	);
}
