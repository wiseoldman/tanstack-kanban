import { EMPTY_CLASSES } from "#/components/ListPage";

import { NewBoardDialog, type TemplateChoice } from "./NewBoardDialog";

/**
 * What `/` shows in place of the list when the User has no Boards yet: says
 * so, and offers New board, the same dialog as the header's New.
 */
export function NoBoards({
	onCreate,
	templates,
}: {
	onCreate: (name: string, templateId?: string) => Promise<void>;
	templates?: ReadonlyArray<TemplateChoice>;
}) {
	return (
		<div className={EMPTY_CLASSES}>
			<p className="font-medium">No boards yet.</p>
			<p className="mt-1 max-w-prose text-muted-foreground text-sm">
				A board holds your columns and cards. Start with a blank one or from a
				template.
			</p>
			<div className="mt-4">
				<NewBoardDialog
					onCreate={onCreate}
					templates={templates}
					label="New board"
				/>
			</div>
		</div>
	);
}
