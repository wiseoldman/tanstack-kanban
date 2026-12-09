import { PlusIcon } from "lucide-react";
import { type FormEvent, useId, useState } from "react";

import { Button } from "#/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "#/components/ui/dialog";
import { Input } from "#/components/ui/input";
import { Label } from "#/components/ui/label";

import { BOARD_NAME_MAX_LENGTH } from "./board-name";

/**
 * The New button and its dialog: asks for a name (at most
 * BOARD_NAME_MAX_LENGTH characters) and hands it, trimmed, to `onCreate`.
 * Closes when that resolves; stays open with an error if it rejects.
 */
export function NewBoardDialog({
	onCreate,
}: {
	onCreate: (name: string) => Promise<void>;
}) {
	const [open, setOpen] = useState(false);
	const [name, setName] = useState("");
	const [busy, setBusy] = useState(false);
	const [failed, setFailed] = useState(false);
	const nameId = useId();
	const trimmed = name.trim();

	function changeOpen(next: boolean) {
		setOpen(next);
		if (next) {
			setName("");
			setFailed(false);
		}
	}

	async function submit(event: FormEvent) {
		event.preventDefault();
		if (!trimmed || busy) return;
		setBusy(true);
		setFailed(false);
		try {
			await onCreate(trimmed);
			setOpen(false);
		} catch {
			setFailed(true);
		} finally {
			setBusy(false);
		}
	}

	return (
		<Dialog open={open} onOpenChange={changeOpen}>
			<DialogTrigger asChild>
				<Button>
					<PlusIcon aria-hidden="true" />
					New
				</Button>
			</DialogTrigger>
			<DialogContent>
				<form onSubmit={submit} className="grid gap-4">
					<DialogHeader>
						<DialogTitle>New board</DialogTitle>
						<DialogDescription>
							A blank board, with no columns or labels yet.
						</DialogDescription>
					</DialogHeader>
					<div className="grid gap-2">
						<Label htmlFor={nameId}>Name</Label>
						<Input
							id={nameId}
							value={name}
							onChange={(event) => setName(event.target.value)}
							maxLength={BOARD_NAME_MAX_LENGTH}
							autoComplete="off"
						/>
					</div>
					{failed && (
						<p role="alert" className="text-destructive text-sm">
							Couldn't create the board. Try again.
						</p>
					)}
					<DialogFooter>
						<Button type="submit" disabled={!trimmed || busy}>
							Create
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
