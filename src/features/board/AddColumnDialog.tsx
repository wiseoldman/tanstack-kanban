import { PlusIcon } from "lucide-react";
import { type FormEvent, useId, useState } from "react";

import { Button } from "#/components/ui/button";
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "#/components/ui/dialog";
import { Input } from "#/components/ui/input";
import { Label } from "#/components/ui/label";

import { COLUMN_NAME_MAX_LENGTH } from "./board-name";
import { failureText } from "./limits";

/**
 * The board header's Add column button and its dialog: asks for a name and
 * hands it, trimmed, to `onAdd`, which adds the Column at the end of the
 * Board. Closes when that resolves; stays open with an error, and the name
 * kept, if it rejects.
 */
export function AddColumnDialog({
	onAdd,
}: {
	onAdd: (name: string) => Promise<void>;
}) {
	const [open, setOpen] = useState(false);
	const [name, setName] = useState("");
	const [busy, setBusy] = useState(false);
	const [failure, setFailure] = useState<string | null>(null);
	const nameId = useId();
	const trimmed = name.trim();

	function changeOpen(next: boolean) {
		setOpen(next);
		if (next) {
			setName("");
			setFailure(null);
		}
	}

	async function submit(event: FormEvent) {
		event.preventDefault();
		if (!trimmed || busy) return;
		setBusy(true);
		setFailure(null);
		try {
			await onAdd(trimmed);
			setOpen(false);
		} catch (error) {
			setFailure(failureText(error, "Couldn't add the column. Try again."));
		} finally {
			setBusy(false);
		}
	}

	return (
		<Dialog open={open} onOpenChange={changeOpen}>
			<DialogTrigger asChild>
				<Button variant="outline">
					<PlusIcon aria-hidden="true" />
					Add column
				</Button>
			</DialogTrigger>
			<DialogContent>
				<form onSubmit={submit} className="grid gap-4">
					<DialogHeader>
						<DialogTitle>Add column</DialogTitle>
						<DialogDescription>
							It goes at the end of the board.
						</DialogDescription>
					</DialogHeader>
					<div className="grid gap-2">
						<Label htmlFor={nameId}>Name</Label>
						<Input
							id={nameId}
							value={name}
							onChange={(event) => setName(event.target.value)}
							maxLength={COLUMN_NAME_MAX_LENGTH}
							autoComplete="off"
						/>
					</div>
					{failure && (
						<p role="alert" className="text-destructive text-sm">
							{failure}
						</p>
					)}
					<DialogFooter>
						<DialogClose asChild>
							<Button variant="outline">Cancel</Button>
						</DialogClose>
						<Button type="submit" disabled={!trimmed || busy}>
							Add
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
