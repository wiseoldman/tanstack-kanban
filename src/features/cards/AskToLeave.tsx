import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "#/components/ui/alert-dialog";

/**
 * Asks before an open Card is left with text that would be lost: a
 * `description` that is too long to save, or a changed `comment`.
 */
export function AskToLeave({
	open,
	description,
	comment,
	onStay,
	onLeave,
	onCloseAutoFocus,
}: {
	open: boolean;
	description: boolean;
	comment: boolean;
	onStay: () => void;
	onLeave: () => void;
	onCloseAutoFocus: (event: Event) => void;
}) {
	return (
		<AlertDialog open={open} onOpenChange={(next) => next || onStay()}>
			<AlertDialogContent onCloseAutoFocus={onCloseAutoFocus}>
				<AlertDialogHeader>
					<AlertDialogTitle>Leave without saving?</AlertDialogTitle>
					<AlertDialogDescription>
						{description && "The description is too long to save. "}
						{comment && "A comment you changed isn't saved. "}
						If you leave now, your changes are lost.
					</AlertDialogDescription>
				</AlertDialogHeader>
				<AlertDialogFooter>
					<AlertDialogCancel>Stay</AlertDialogCancel>
					<AlertDialogAction variant="destructive" onClick={onLeave}>
						Leave
					</AlertDialogAction>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);
}

/** Back to the changed comment, if its box is there, when the User stays. */
export function focusEditedComment(event: Event, card: HTMLElement | null) {
	const box = card?.querySelector<HTMLElement>('[aria-label="Edit comment"]');
	if (!box) return;
	event.preventDefault();
	box.focus();
}
