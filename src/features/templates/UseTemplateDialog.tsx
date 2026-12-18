import { CopyPlusIcon, PlusIcon } from "lucide-react";

import { PAGE_ACTION_CLASSES } from "#/components/ListPage";
import { Button } from "#/components/ui/button";

import { NameDialog } from "./NameDialog";

const USE_TEMPLATE_DIALOG = {
	description:
		"A board with a copy of this template's columns, cards and labels.",
	nameLabel: "Board name",
	submitLabel: "Create board",
	failed: "Couldn't create the board. Try again.",
} as const;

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
	return (
		<NameDialog
			trigger={
				<Button>
					<CopyPlusIcon aria-hidden="true" />
					Use template
				</Button>
			}
			title={`New board from ${templateName}`}
			{...USE_TEMPLATE_DIALOG}
			onSubmit={onUse}
		/>
	);
}

/**
 * The same dialog opened from an own Template's actions menu (`open`,
 * `onOpenChange`), with no button of its own. `onCloseAutoFocus` sends
 * focus back when it closes.
 */
export function UseTemplateMenuDialog({
	templateName,
	onUse,
	open,
	onOpenChange,
	onCloseAutoFocus,
}: {
	templateName: string;
	onUse: (name: string) => Promise<void>;
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onCloseAutoFocus?: (event: Event) => void;
}) {
	return (
		<NameDialog
			open={open}
			onOpenChange={onOpenChange}
			onCloseAutoFocus={onCloseAutoFocus}
			title={`New board from ${templateName}`}
			{...USE_TEMPLATE_DIALOG}
			onSubmit={onUse}
		/>
	);
}

/**
 * The Make template dialog, opened from a Board's actions menu (`open`,
 * `onOpenChange`): asks for the new Template's name and hands it, trimmed,
 * to `onMake`. `onCloseAutoFocus` sends focus back when it closes.
 */
export function MakeTemplateDialog({
	boardName,
	onMake,
	open,
	onOpenChange,
	onCloseAutoFocus,
}: {
	boardName: string;
	onMake: (name: string) => Promise<void>;
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onCloseAutoFocus?: (event: Event) => void;
}) {
	return (
		<NameDialog
			open={open}
			onOpenChange={onOpenChange}
			onCloseAutoFocus={onCloseAutoFocus}
			title={`New template from ${boardName}`}
			description="A template with a copy of this board's columns, cards and labels. Later changes to either don't reach the other."
			nameLabel="Template name"
			submitLabel="Create template"
			failed="Couldn't create the template. Try again."
			onSubmit={onMake}
		/>
	);
}

/**
 * The New button on the Templates page and its dialog: asks for an empty
 * Template's name and hands it, trimmed, to `onCreate`.
 */
export function NewTemplateDialog({
	onCreate,
}: {
	onCreate: (name: string) => Promise<void>;
}) {
	return (
		<NameDialog
			trigger={
				<Button className={PAGE_ACTION_CLASSES}>
					<PlusIcon aria-hidden="true" />
					New
				</Button>
			}
			title="New template"
			description="An empty template, with no columns or labels yet."
			nameLabel="Name"
			submitLabel="Create"
			failed="Couldn't create the template. Try again."
			onSubmit={onCreate}
		/>
	);
}
