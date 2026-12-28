import { cn } from "cn";
import { useId, useLayoutEffect, useRef, useState } from "react";

import { Textarea } from "#/components/ui/textarea";

import { CARD_DESCRIPTION_MAX_LENGTH } from "./card-text";
import { DescriptionText } from "./DescriptionText";
import { loadOnce, useHydrated, useLoaded } from "./load-once";

/** What the box says about the text it is for. */
interface Words {
	placeholder: string;
	/** For the plain text box, which has no / menu. */
	plainPlaceholder: string;
	/** What to do about text that is too long. */
	shorten: string;
}

const DESCRIPTION_WORDS: Words = {
	placeholder: "Add a description, or type / for formats…",
	plainPlaceholder: "Add a description…",
	shorten: "Shorten the description to save it.",
};

/** For formatted text, which looks like text on its dialog or page, not an input box. */
const BOX =
	"card-description block max-h-[45svh] w-full overflow-y-auto bg-transparent text-base outline-none md:text-sm";

export interface DescriptionEditorProps {
	/** Its name for a screen reader. */
	label: string;
	/** The id of what is wrong with the text, if anything is. */
	describedBy?: string;
	placeholder: string;
	/** For the plain text box. */
	plainPlaceholder: string;
	/** Markdown. */
	value: string;
	/**
	 * What counts as unchanged, `value` at first unless given: changed back to
	 * it, the text is exactly this again, also where the editor would write it
	 * differently. When given, spaces at its end don't count as a change.
	 */
	saved?: string;
	/** Starts with the focus, at the end of the text. */
	autoFocus?: boolean;
	/** Called with the new Markdown when the User changes the text. */
	onChange: (value: string) => void;
	onBlur?: () => void;
	/** On Ctrl or Cmd with Enter, which is a new line without it. */
	onSubmit?: () => void;
	className: string;
}

const editor = loadOnce<DescriptionEditorProps>(
	() => import("./DescriptionEditor"),
);

/** Loads the editor ahead of the first box that needs it; only in a browser. */
export const loadEditor = editor.load;

/** Whether a description is too long to be saved. */
export const isDescriptionTooLong = (markdown: string) =>
	markdown.length > CARD_DESCRIPTION_MAX_LENGTH;

/** Whether a key is Ctrl or Cmd with Enter. */
export const isSubmitKey = (event: {
	key: string;
	ctrlKey: boolean;
	metaKey: boolean;
	shiftKey: boolean;
	altKey: boolean;
}) =>
	event.key === "Enter" &&
	(event.ctrlKey || event.metaKey) &&
	!event.shiftKey &&
	!event.altKey;

/**
 * A Card's description, or with other `words` another text by the same rules,
 * like a comment: Markdown, shown formatted and edited in place. The editor
 * loads when the box is first shown, unless `loadEditor` came before. Until
 * then the text is there to read (`DescriptionText`). Text over the limit
 * isn't cut off: the box says so, and what it is in mustn't save it
 * (`isDescriptionTooLong`).
 */
export function DescriptionBox({
	value,
	className = "",
	surfaceClassName = "bg-popover",
	words = DESCRIPTION_WORDS,
	...props
}: Pick<
	DescriptionEditorProps,
	"label" | "value" | "saved" | "autoFocus" | "onChange" | "onBlur" | "onSubmit"
> & {
	/** For its height. */
	className?: string;
	/** The background it is on, a dialog's unless given. */
	surfaceClassName?: string;
	/** A description's unless given. */
	words?: Words;
}) {
	const errorId = useId();
	const box = cn(BOX, className);
	const over = value.length - CARD_DESCRIPTION_MAX_LENGTH;
	// The editor needs a browser.
	const hydrated = useHydrated();
	const loaded = useLoaded(editor);
	const Editor = loaded === "failed" ? PlainEditor : loaded;

	return (
		// The column's 0: a long word would otherwise widen the box, not wrap.
		<div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2">
			{hydrated && Editor ? (
				<Editor
					{...props}
					value={value}
					placeholder={words.placeholder}
					plainPlaceholder={words.plainPlaceholder}
					describedBy={over > 0 ? errorId : undefined}
					className={box}
				/>
			) : (
				<div aria-busy="true">
					{value ? (
						<DescriptionText markdown={value} className={box} />
					) : (
						<div className={box}>
							<p className="text-muted-foreground">{words.placeholder}</p>
						</div>
					)}
				</div>
			)}
			{over > 0 && (
				<p
					id={errorId}
					role="alert"
					// Stays on screen while a long description scrolls.
					className={cn(
						"sticky bottom-0 py-1 text-destructive text-sm",
						surfaceClassName,
					)}
				>
					{over.toLocaleString("en")} {over === 1 ? "character" : "characters"}{" "}
					too long. {words.shorten}
				</p>
			)}
		</div>
	);
}

/** When the editor can't be loaded, like offline: the Markdown as it is. */
function PlainEditor({
	label,
	describedBy,
	plainPlaceholder,
	value,
	autoFocus,
	onChange,
	onBlur,
	onSubmit,
	className,
}: DescriptionEditorProps) {
	const box = useRef<HTMLTextAreaElement>(null);
	const [focusFirst] = useState(autoFocus);
	useLayoutEffect(() => {
		if (!focusFirst || !box.current) return;
		box.current.focus();
		box.current.setSelectionRange(-1, -1);
	}, [focusFirst]);
	return (
		<Textarea
			ref={box}
			aria-label={label}
			aria-describedby={describedBy}
			aria-invalid={describedBy !== undefined}
			placeholder={plainPlaceholder}
			value={value}
			onChange={(event) => onChange(event.target.value)}
			onBlur={onBlur}
			onKeyDown={(event) => {
				if (!onSubmit || !isSubmitKey(event)) return;
				event.preventDefault();
				onSubmit();
			}}
			className={cn(
				className,
				"rounded-none border-0 p-0 focus-visible:ring-0 aria-invalid:ring-0 dark:bg-transparent",
			)}
		/>
	);
}
