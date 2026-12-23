import {
	lazy,
	Suspense,
	useId,
	useLayoutEffect,
	useRef,
	useState,
} from "react";

import { Textarea } from "#/components/ui/textarea";

import { CARD_DESCRIPTION_MAX_LENGTH } from "./card-text";

const PLACEHOLDER = "Add a description, or type / for formats…";

/** Textarea's looks (components/ui/textarea.tsx), for formatted text. */
const BOX =
	"card-description block max-h-[45svh] w-full overflow-y-auto rounded-lg border border-input bg-transparent px-2.5 py-2 text-base outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm dark:bg-input/30 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40";

export interface DescriptionEditorProps {
	id?: string;
	/** Its name for a screen reader, or the id of the element that has it. */
	label?: string;
	labelledBy?: string;
	/** The id of what is wrong with the text, if anything is. */
	describedBy?: string;
	placeholder: string;
	/** Markdown. */
	value: string;
	/** Called with the new Markdown when the User changes the text. */
	onChange: (value: string) => void;
	onBlur?: () => void;
	className: string;
	/**
	 * In pixels, of what it takes the place of, if anything. It stays that high
	 * until the User changes the text, so that the dialog doesn't jump.
	 */
	height: number | undefined;
}

const DescriptionEditor = lazy(() =>
	import("./DescriptionEditor").catch(() => ({ default: PlainEditor })),
);

/** Whether a description is too long to be saved. */
export const isDescriptionTooLong = (markdown: string) =>
	markdown.length > CARD_DESCRIPTION_MAX_LENGTH;

/**
 * A Card's description: Markdown, shown formatted and edited in place. The
 * editor loads when the box is first shown; until then the Markdown itself is
 * there to read. Text over the limit isn't cut off: the box says so, and its
 * dialog mustn't save it (`isDescriptionTooLong`).
 */
export function DescriptionBox({
	value,
	className = "",
	...props
}: Pick<
	DescriptionEditorProps,
	"id" | "label" | "labelledBy" | "value" | "onChange" | "onBlur"
> & {
	/** For its height. */
	className?: string;
}) {
	const errorId = useId();
	const [height, setHeight] = useState<number>();
	const over = value.length - CARD_DESCRIPTION_MAX_LENGTH;

	return (
		<div className="grid min-w-0 gap-2">
			<Suspense
				fallback={
					<Loading
						value={value}
						className={`${BOX} ${className}`}
						onHeight={setHeight}
					/>
				}
			>
				<DescriptionEditor
					{...props}
					value={value}
					placeholder={PLACEHOLDER}
					describedBy={over > 0 ? errorId : undefined}
					className={`${BOX} ${className}`}
					height={height}
				/>
			</Suspense>
			{over > 0 && (
				<p id={errorId} role="alert" className="text-destructive text-sm">
					{over.toLocaleString("en")} {over === 1 ? "character" : "characters"}{" "}
					too long. Shorten the description to save it.
				</p>
			)}
		</div>
	);
}

function Loading({
	value,
	className,
	onHeight,
}: {
	value: string;
	className: string;
	onHeight: (pixels: number) => void;
}) {
	const box = useRef<HTMLDivElement>(null);
	useLayoutEffect(() => {
		onHeight(box.current?.offsetHeight ?? 0);
	}, [onHeight]);
	return (
		<div ref={box} aria-busy="true" className={className}>
			{value ? (
				<p className="whitespace-pre-wrap">{value}</p>
			) : (
				<p className="text-muted-foreground">{PLACEHOLDER}</p>
			)}
		</div>
	);
}

/** When the editor can't be loaded, like offline: the Markdown as it is. */
function PlainEditor({
	id,
	label,
	labelledBy,
	describedBy,
	value,
	onChange,
	onBlur,
	height,
}: DescriptionEditorProps) {
	return (
		<Textarea
			id={id}
			aria-label={label}
			aria-labelledby={labelledBy}
			aria-describedby={describedBy}
			aria-invalid={describedBy !== undefined}
			// Not `placeholder`: this one has no / menu.
			placeholder="Add a description…"
			value={value}
			onChange={(event) => onChange(event.target.value)}
			onBlur={onBlur}
			className="max-h-[45svh]"
			style={{ minHeight: height }}
		/>
	);
}
