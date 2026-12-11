import { type ReactNode, useId } from "react";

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
 * A button (`trigger`) that opens a dialog asking for one name, for a new
 * Board or Template, and hands it, trimmed, to `onSubmit`. Closes when that
 * resolves; stays open with `failed` shown if it rejects. Without a
 * `trigger`, `open` and `onOpenChange` open and close it (e.g. from a menu
 * item), and `onCloseAutoFocus` can send focus somewhere sensible.
 */
export function NameDialog({
	trigger,
	open: controlledOpen,
	onOpenChange,
	onCloseAutoFocus,
	title,
	description,
	nameLabel,
	submitLabel,
	failed: failedText,
	onSubmit,
}: {
	trigger?: ReactNode;
	open?: boolean;
	onOpenChange?: (open: boolean) => void;
	onCloseAutoFocus?: (event: Event) => void;
	title: string;
	description: string;
	nameLabel: string;
	submitLabel: string;
	failed: string;
	onSubmit: (name: string) => Promise<void>;
}) {
	const { open, changeOpen, name, setName, canSubmit, failed, submit } =
		useBoardNameDialog(
			onSubmit,
			undefined,
			controlledOpen === undefined
				? undefined
				: { open: controlledOpen, onOpenChange: onOpenChange ?? (() => {}) },
		);
	const nameId = useId();

	return (
		<Dialog open={open} onOpenChange={changeOpen}>
			{trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>}
			<DialogContent onCloseAutoFocus={onCloseAutoFocus}>
				<form onSubmit={submit} className="grid gap-4">
					<DialogHeader>
						<DialogTitle>{title}</DialogTitle>
						<DialogDescription>{description}</DialogDescription>
					</DialogHeader>
					<div className="grid gap-2">
						<Label htmlFor={nameId}>{nameLabel}</Label>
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
							{failedText}
						</p>
					)}
					<DialogFooter>
						<Button type="submit" disabled={!canSubmit}>
							{submitLabel}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
