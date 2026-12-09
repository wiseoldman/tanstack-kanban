import { CopyPlusIcon } from "lucide-react";
import { useId } from "react";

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
import { BOARD_NAME_MAX_LENGTH } from "#/features/board/board-name";
import { useBoardNameDialog } from "#/features/board/use-board-name-dialog";

/**
 * The Use template button and its dialog: asks for the new Board's name and
 * hands it, trimmed, to `onUse`. Closes when that resolves; stays open with
 * an error if it rejects.
 */
export function UseTemplateDialog({
	templateName,
	onUse,
}: {
	templateName: string;
	onUse: (name: string) => Promise<void>;
}) {
	const { open, changeOpen, name, setName, canSubmit, failed, submit } =
		useBoardNameDialog(onUse);
	const nameId = useId();

	return (
		<Dialog open={open} onOpenChange={changeOpen}>
			<DialogTrigger asChild>
				<Button>
					<CopyPlusIcon aria-hidden="true" />
					Use template
				</Button>
			</DialogTrigger>
			<DialogContent>
				<form onSubmit={submit} className="grid gap-4">
					<DialogHeader>
						<DialogTitle>New board from {templateName}</DialogTitle>
						<DialogDescription>
							A board with a copy of this template's columns, cards and labels.
						</DialogDescription>
					</DialogHeader>
					<div className="grid gap-2">
						<Label htmlFor={nameId}>Board name</Label>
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
						<Button type="submit" disabled={!canSubmit}>
							Create board
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
