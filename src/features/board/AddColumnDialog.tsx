import { useId } from "react";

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
import { useBoardNameDialog } from "./use-board-name-dialog";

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
	const { changeOpen, name, setName, canSubmit, failure, submit } =
		useBoardNameDialog(
			onAdd,
			"Couldn't add the column. Try again.",
			undefined,
			{ open, onOpenChange },
		);
	const nameId = useId();

	return (
		<Dialog open={open} onOpenChange={changeOpen}>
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
						<Button type="submit" disabled={!canSubmit}>
							Add
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
