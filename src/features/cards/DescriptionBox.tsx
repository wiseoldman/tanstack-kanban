import { cn } from "cn";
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

/** For formatted text, with or without a border. */
const BOX =
	"card-description block max-h-[45svh] w-full overflow-y-auto bg-transparent text-base outline-none md:text-sm";

/** Textarea's looks (components/ui/textarea.tsx). */
const BORDERED =
	"rounded-lg border border-input px-2.5 py-2 transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:bg-input/30 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40";

export interface DescriptionEditorProps {
	/** Its name for a screen reader. */
	label: string;
	/** The id of what is wrong with the text, if anything is. */
	describedBy?: string;
	placeholder: string;
	/** Markdown. */
	value: string;
	/** Called with the new Markdown when the User changes the text. */
	onChange: (value: string) => void;
	onBlur?: () => void;
	/** Looks like text on the dialog instead of an input box. */
	borderless?: boolean;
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
	borderless = false,
	className = "",
	...props
}: Pick<
	DescriptionEditorProps,
	"label" | "value" | "onChange" | "onBlur" | "borderless"
> & {
	/** For its height. */
	className?: string;
}) {
	const errorId = useId();
	const [height, setHeight] = useState<number>();
	const box = cn(BOX, !borderless && BORDERED, className);
	const over = value.length - CARD_DESCRIPTION_MAX_LENGTH;

	return (
		<div className="grid min-w-0 gap-2">
			<Suspense
				fallback={
					<Loading value={value} className={box} onHeight={setHeight} />
				}
			>
				<DescriptionEditor
					{...props}
					value={value}
					placeholder={PLACEHOLDER}
					describedBy={over > 0 ? errorId : undefined}
					borderless={borderless}
					className={box}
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
	label,
	describedBy,
	value,
	onChange,
	onBlur,
	borderless,
	height,
}: DescriptionEditorProps) {
	return (
		<Textarea
			aria-label={label}
			aria-describedby={describedBy}
			aria-invalid={describedBy !== undefined}
			// Not `placeholder`: this one has no / menu.
			placeholder="Add a description…"
			value={value}
			onChange={(event) => onChange(event.target.value)}
			onBlur={onBlur}
			className={cn(
				"max-h-[45svh]",
				borderless &&
					"rounded-none border-0 p-0 focus-visible:ring-0 aria-invalid:ring-0 dark:bg-transparent",
			)}
			style={{ minHeight: height }}
		/>
	);
}
