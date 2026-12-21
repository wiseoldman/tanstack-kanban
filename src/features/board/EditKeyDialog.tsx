import { type FormEvent, useId, useState } from "react";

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

import {
	BOARD_KEY_MAX_LENGTH,
	BOARD_KEY_MIN_LENGTH,
	isBoardKey,
	normalizeBoardKey,
} from "./board-key";
import type { BoardKeyChange } from "./queries";

/**
 * How saving a key went: `saved`, or why nothing was saved
 * (`BoardKeyChange`'s errors).
 */
export type KeyOutcome =
	"saved" | Extract<BoardKeyChange, { error: unknown }>["error"];

/** What a key may hold, as the hint under the box says it. */
const RULE = `${BOARD_KEY_MIN_LENGTH} to ${BOARD_KEY_MAX_LENGTH} letters A–Z or digits.`;
const FORMAT = `Use ${RULE}`;

/**
 * The Board actions menu's Edit key dialog, opened and closed by the
 * caller. It starts from `currentKey` each time it opens, uppercases what
 * is typed, and hands the key to `onSave`. A key that isn't 2 to 5 of A-Z
 * and 0-9 shows an error beside the box and isn't sent; a `taken` or
 * `invalid` answer shows one too. Closes once `onSave` says `saved`; stays
 * open, the key kept, when it rejects.
 */
export function EditKeyDialog({
	currentKey,
	onSave,
	open,
	onOpenChange,
	onCloseAutoFocus,
}: {
	/** The Board's key now; null while it has none. */
	currentKey: string | null;
	onSave: (key: string) => Promise<KeyOutcome>;
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onCloseAutoFocus?: (event: Event) => void;
}) {
	const [key, setKey] = useState(currentKey ?? "");
	const [error, setError] = useState<string | null>(null);
	const [failed, setFailed] = useState(false);
	const [busy, setBusy] = useState(false);
	const keyId = useId();
	const hintId = useId();
	const errorId = useId();

	// Starts from the current key each time it opens.
	const [wasOpen, setWasOpen] = useState(open);
	if (open !== wasOpen) {
		setWasOpen(open);
		if (open) {
			setKey(currentKey ?? "");
			setError(null);
			setFailed(false);
		}
	}

	function change(next: string) {
		setKey(next.toUpperCase());
		setError(null);
		setFailed(false);
	}

	async function submit(event: FormEvent) {
		event.preventDefault();
		if (busy) return;
		const next = normalizeBoardKey(key);
		if (!isBoardKey(next)) {
			setError(FORMAT);
			return;
		}
		setBusy(true);
		setFailed(false);
		try {
			const outcome = await onSave(next);
			if (outcome === "saved") onOpenChange(false);
			else
				setError(
					outcome === "taken"
						? `Another of your boards already uses ${next}.`
						: FORMAT,
				);
		} catch {
			setFailed(true);
		} finally {
			setBusy(false);
		}
	}

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent onCloseAutoFocus={onCloseAutoFocus}>
				<form onSubmit={submit} className="grid gap-4" noValidate>
					<DialogHeader>
						<DialogTitle>Edit key</DialogTitle>
						<DialogDescription>
							Every card on this board is numbered with its key, like{" "}
							{currentKey ?? "KEY"}-12, and takes the new one. Links that use
							the old key stop working.
						</DialogDescription>
					</DialogHeader>
					<div className="grid gap-2">
						<Label htmlFor={keyId}>Key</Label>
						<Input
							id={keyId}
							value={key}
							onChange={(event) => change(event.target.value)}
							maxLength={BOARD_KEY_MAX_LENGTH}
							autoComplete="off"
							autoCapitalize="characters"
							spellCheck={false}
							aria-invalid={error !== null || undefined}
							aria-describedby={error ? errorId : hintId}
							className="font-mono uppercase"
						/>
						{error ? (
							<p id={errorId} className="text-destructive text-sm">
								{error}
							</p>
						) : (
							<p id={hintId} className="text-muted-foreground text-sm">
								{RULE}
							</p>
						)}
					</div>
					{failed && (
						<p role="alert" className="text-destructive text-sm">
							Couldn't save the key. Try again.
						</p>
					)}
					<DialogFooter>
						<DialogClose asChild>
							<Button variant="outline">Cancel</Button>
						</DialogClose>
						<Button type="submit" disabled={busy}>
							Save
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
