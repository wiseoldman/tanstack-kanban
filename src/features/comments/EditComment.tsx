import { Button } from "#/components/ui/button";

import { CommentForm } from "./CommentForm";
import { useCommentEdit } from "./comment-edits";

const WORDS = {
	placeholder: "Write a comment…",
	plainPlaceholder: "Write a comment…",
	shorten: "Shorten the comment to save it.",
};

/**
 * A comment in the box it was written in, to change it, with Save and Cancel.
 * Ctrl or Cmd with Enter saves too, and Escape cancels.
 */
export function EditComment({
	boardId,
	cardId,
	id,
	autoFocus,
}: {
	boardId: string;
	cardId: string;
	id: string;
	autoFocus: boolean;
}) {
	const edit = useCommentEdit(boardId, cardId, id);
	return (
		<CommentForm
			// `focusEditedComment` (cards/AskToLeave.tsx) finds the box by it.
			label="Edit comment"
			value={edit.text}
			saved={edit.saved}
			autoFocus={autoFocus}
			onChange={edit.setText}
			onSubmit={() => void edit.save()}
			onCancel={edit.cancel}
			words={WORDS}
			buttons={
				<>
					<Button
						type="button"
						variant="ghost"
						size="sm"
						aria-disabled={edit.saving}
						className="aria-disabled:opacity-50"
						onClick={edit.cancel}
					>
						Cancel
					</Button>
					<Button
						type="submit"
						size="sm"
						// Not `disabled`, which would drop the focus.
						aria-disabled={!edit.canSave}
						className="aria-disabled:opacity-50"
					>
						Save
					</Button>
				</>
			}
		/>
	);
}
