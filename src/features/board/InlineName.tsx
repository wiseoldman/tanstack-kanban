import { type KeyboardEvent, useRef, useState } from "react";
import { toast } from "sonner";

import { Input } from "#/components/ui/input";
import { cn } from "#/lib/utils";

/**
 * A name that turns into a text box when clicked. Enter or leaving the box
 * saves it through `onRename`, trimmed; Escape, a blank name or an unchanged
 * one puts the old name back. A failed save keeps the box open and says so.
 */
export function InlineName({
	name,
	label,
	maxLength,
	onRename,
	className,
}: {
	name: string;
	/** The text box's accessible name, e.g. "Board name". */
	label: string;
	maxLength: number;
	onRename: (name: string) => Promise<void>;
	className?: string;
}) {
	const [editing, setEditing] = useState(false);
	const [draft, setDraft] = useState(name);
	const [saving, setSaving] = useState(false);
	// Enter, then the blur that follows, must save once; Escape must not save.
	const settled = useRef(false);

	function start() {
		settled.current = false;
		setDraft(name);
		setEditing(true);
	}

	async function commit() {
		if (settled.current) return;
		settled.current = true;
		const trimmed = draft.trim();
		if (!trimmed || trimmed === name) {
			setEditing(false);
			return;
		}
		setSaving(true);
		try {
			await onRename(trimmed);
			setEditing(false);
		} catch {
			settled.current = false;
			toast.error(`Couldn't rename “${name}”. Try again.`);
		} finally {
			setSaving(false);
		}
	}

	function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
		if (event.key === "Enter") {
			event.preventDefault();
			void commit();
		} else if (event.key === "Escape") {
			event.preventDefault();
			settled.current = true;
			setEditing(false);
		}
	}

	if (!editing) {
		return (
			<button
				type="button"
				title="Click to rename"
				onClick={start}
				className={cn(
					"max-w-full cursor-text truncate rounded-md px-1 text-left hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring",
					className,
				)}
			>
				{name}
			</button>
		);
	}

	return (
		<Input
			aria-label={label}
			value={draft}
			maxLength={maxLength}
			readOnly={saving}
			autoComplete="off"
			autoFocus
			onFocus={(event) => event.currentTarget.select()}
			onChange={(event) => setDraft(event.target.value)}
			onKeyDown={onKeyDown}
			onBlur={() => void commit()}
			className={cn("h-auto px-1 py-0", className)}
		/>
	);
}
