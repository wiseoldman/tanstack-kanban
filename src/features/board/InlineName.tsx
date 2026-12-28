import { cn } from "cn";
import {
	type ChangeEvent,
	type FocusEvent,
	type KeyboardEvent,
	useRef,
	useState,
} from "react";
import { toast } from "sonner";

type BoxElement = HTMLInputElement | HTMLTextAreaElement;

// On a phone a wrapping name has lines of even length, rather than ending in
// "…", both at rest and while it is renamed.
const WRAPS_ON_PHONE =
	"max-md:wrap-break-word max-md:text-balance max-md:whitespace-pre-wrap";

// What the box and its unseen copy share. Text under 16px grows to it on a
// phone, so that iOS doesn't zoom the page on focus.
const STACKED_TEXT_CLASSES =
	"col-start-1 row-start-1 px-1 max-md:text-[length:max(1em,16px)]";

/**
 * A name that turns into a text box when clicked, one that looks like the
 * name did: just the text, with a caret. Enter or leaving the box
 * saves it through `onRename`, trimmed; Escape, a blank name or an unchanged
 * one puts the old name back. A failed save keeps the box open and says so.
 */
export function InlineName({
	name,
	label,
	maxLength,
	onRename,
	wrapsOnPhone = false,
	className,
}: {
	name: string;
	/** The text box's accessible name, e.g. "Board name". */
	label: string;
	maxLength: number;
	onRename: (name: string) => Promise<void>;
	/** On a phone the whole name shows, over several lines if it needs them. */
	wrapsOnPhone?: boolean;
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

	function onKeyDown(event: KeyboardEvent) {
		if (event.key === "Enter") {
			event.preventDefault();
			void commit();
		} else if (event.key === "Escape") {
			event.preventDefault();
			settled.current = true;
			setEditing(false);
		}
	}

	const wrapClasses = wrapsOnPhone && WRAPS_ON_PHONE;

	if (!editing) {
		return (
			<button
				type="button"
				title="Click to rename"
				onClick={start}
				className={cn(
					"max-w-full cursor-text truncate rounded-md px-1 text-left hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring",
					wrapClasses,
					className,
				)}
			>
				{name}
			</button>
		);
	}

	// A name that wraps needs a textarea; an input holds one line.
	const Box = wrapsOnPhone ? "textarea" : "input";

	// The box lies over an unseen copy of the draft, which gives it the width
	// the text takes, and the height when it wraps.
	return (
		<span
			className={cn(
				"inline-grid max-w-full grid-cols-[minmax(0,max-content)] text-left",
				className,
			)}
		>
			<span
				aria-hidden="true"
				className={cn(
					STACKED_TEXT_CLASSES,
					"invisible overflow-hidden whitespace-pre",
					wrapClasses,
				)}
			>
				{draft || " "}
			</span>
			<Box
				aria-label={label}
				value={draft}
				maxLength={maxLength}
				readOnly={saving}
				autoComplete="off"
				autoFocus
				{...(wrapsOnPhone ? { rows: 1, cols: 1 } : { size: 1 })}
				onFocus={(event: FocusEvent<BoxElement>) => {
					// Backward, so that a name too long for its box shows its
					// start, as it did before the click.
					const box = event.currentTarget;
					box.setSelectionRange(0, box.value.length, "backward");
					box.scrollLeft = 0;
				}}
				onChange={(event: ChangeEvent<BoxElement>) =>
					// A pasted line break would otherwise be saved in the name.
					setDraft(event.target.value.replace(/[\r\n]+/g, " "))
				}
				onKeyDown={onKeyDown}
				onBlur={() => void commit()}
				className={cn(
					STACKED_TEXT_CLASSES,
					"w-full min-w-0 resize-none overflow-hidden whitespace-pre bg-transparent outline-none",
					wrapClasses,
				)}
			/>
		</span>
	);
}
