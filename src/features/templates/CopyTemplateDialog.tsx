import { cn } from "cn";
import { type FormEvent, useId, useState } from "react";
import { toast } from "sonner";

import { Button } from "#/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "#/components/ui/dialog";
import { RadioGroup, RadioGroupItem } from "#/components/ui/radio-group";
import { failureText } from "#/features/board/limits";

/**
 * The Copy to workspace dialog, opened from an own Template's actions menu
 * (`open`, `onOpenChange`): picks one of `workspaces`, the first one to start
 * with, and hands its id to `onCopy`. When that resolves it closes and says
 * where the copy went; if it rejects it stays open, showing the limit the
 * copy would have passed, or else that it failed. `onCloseAutoFocus` sends
 * focus back when it closes.
 */
export function CopyTemplateDialog({
	templateName,
	workspaces,
	onCopy,
	open,
	onOpenChange,
	onCloseAutoFocus,
}: {
	templateName: string;
	workspaces: ReadonlyArray<{ id: string; name: string }>;
	onCopy: (workspaceId: string) => Promise<void>;
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onCloseAutoFocus?: (event: Event) => void;
}) {
	const [picked, setPicked] = useState<string>();
	const [busy, setBusy] = useState(false);
	const [failure, setFailure] = useState<string | null>(null);
	const idPrefix = useId();
	// Names may repeat, so the choice is by id. The one picked can go away.
	const chosen = workspaces.find((w) => w.id === picked) ?? workspaces[0];

	// Starts afresh each time it opens.
	const [wasOpen, setWasOpen] = useState(open);
	if (open !== wasOpen) {
		setWasOpen(open);
		if (open) {
			setPicked(undefined);
			setFailure(null);
		}
	}

	async function submit(event: FormEvent) {
		event.preventDefault();
		if (!chosen || busy) return;
		setBusy(true);
		setFailure(null);
		try {
			await onCopy(chosen.id);
			onOpenChange(false);
			toast.success(`Copied “${templateName}” to ${chosen.name}.`);
		} catch (error) {
			setFailure(failureText(error, "Couldn't copy the template. Try again."));
		} finally {
			setBusy(false);
		}
	}

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent onCloseAutoFocus={onCloseAutoFocus}>
				<form onSubmit={submit} className="grid gap-4">
					<DialogHeader>
						<DialogTitle>Copy {templateName} to a workspace</DialogTitle>
						<DialogDescription>
							That workspace gets its own copy. Later changes to either don't
							reach the other.
						</DialogDescription>
					</DialogHeader>
					<RadioGroup
						aria-label="Workspace"
						value={chosen?.id}
						onValueChange={setPicked}
						className="max-h-[40dvh] overflow-y-auto"
					>
						{workspaces.map((workspace) => (
							<label
								key={workspace.id}
								htmlFor={`${idPrefix}-${workspace.id}`}
								className={cn(
									"flex cursor-pointer items-center gap-3 rounded-md border px-3 py-2 text-sm has-focus-visible:outline-2 has-focus-visible:outline-ring",
									workspace.id === chosen?.id && "border-primary bg-accent",
								)}
							>
								<RadioGroupItem
									id={`${idPrefix}-${workspace.id}`}
									value={workspace.id}
								/>
								<span className="min-w-0 break-words font-medium">
									{workspace.name}
								</span>
							</label>
						))}
					</RadioGroup>
					{failure && (
						<p role="alert" className="text-destructive text-sm">
							{failure}
						</p>
					)}
					<DialogFooter>
						<Button type="submit" disabled={!chosen || busy}>
							Copy
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
