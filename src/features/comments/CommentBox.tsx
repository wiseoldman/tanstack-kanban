import { Button } from "#/components/ui/button";

import { CommentForm } from "./CommentForm";
import { useCommentDraft } from "./comment-draft";

const WORDS = {
	placeholder: "Write a comment…",
	plainPlaceholder: "Write a comment…",
	shorten: "Shorten the comment to post it.",
};

/**
 * Where the User writes a comment on a Card: the description's editor, with a
 * Comment button. Ctrl or Cmd with Enter posts too. What isn't posted is there
 * again when the Card is next opened.
 */
export function CommentBox({
	boardId,
	cardId,
}: {
	boardId: string;
	cardId: string;
}) {
	const { text, canPost, setText, post } = useCommentDraft(boardId, cardId);
	return (
		<CommentForm
			label="Write a comment"
			value={text}
			onChange={setText}
			onSubmit={() => void post()}
			words={WORDS}
			buttons={
				<Button
					type="submit"
					size="sm"
					// Not `disabled`, which would drop the focus once it is posted.
					aria-disabled={!canPost}
					className="aria-disabled:opacity-50"
				>
					Comment
				</Button>
			}
		/>
	);
}
