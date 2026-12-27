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
} from "#/components/ui/dialog";
import { Input } from "#/components/ui/input";
import { Label } from "#/components/ui/label";

import { COLUMN_NAME_MAX_LENGTH } from "./board-name";
import { failureText } from "./limits";

/**
 * The Add column dialog, opened and closed by the caller: asks for a name
 * and hands it, trimmed, to `onAdd`, which adds the Column at the end of the
 * Board. Closes when that resolves; stays open with an error, and the name
 * kept, if it rejects. Starts empty each time it opens.
 */
export function AddColumnDialog({
	onAdd,
	open,
	onOpenChange,
	onCloseAutoFocus,
}: {
	onAdd: (name: string) => Promise<void>;
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onCloseAutoFocus?: (event: Event) => void;
}) {
	const [name, setName] = useState("");
	const [busy, setBusy] = useState(false);
	const [failure, setFailure] = useState<string | null>(null);
	const nameId = useId();
	const trimmed = name.trim();

	const [wasOpen, setWasOpen] = useState(open);
	if (open !== wasOpen) {
		setWasOpen(open);
		if (open) {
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
			onOpenChange(false);
		} catch (error) {
			setFailure(failureText(error, "Couldn't add the column. Try again."));
		} finally {
			setBusy(false);
		}
	}

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent onCloseAutoFocus={onCloseAutoFocus}>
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
