import { cn } from "#/lib/utils";

import { CHIP_CLASSES, SWATCH_CLASSES } from "./label-colors";
import type { Label } from "./schema";

export type LabelView = Pick<Label, "id" | "name" | "color">;

/**
 * A Label as a small chip in its colour. The line height is as tall as the
 * chip (`text-xs/5` with `h-5`), which centres the name. It rides on the size
 * class because cn() drops a `leading-*` class written before `text-xs`.
 */
export function LabelChip({
	label,
	className,
}: {
	label: Pick<LabelView, "name" | "color">;
	className?: string;
}) {
	return (
		<span
			className={cn(
				"inline-block h-5 max-w-full truncate rounded-full px-2 font-medium text-xs/5",
				CHIP_CLASSES[label.color],
				className,
			)}
		>
			{label.name}
		</span>
	);
}

/** A round dot of the Label's colour. */
export function Swatch({
	color,
	className,
}: {
	color: LabelView["color"];
	className?: string;
}) {
	return (
		<span
			aria-hidden="true"
			className={cn(
				"inline-block size-3 shrink-0 rounded-full",
				SWATCH_CLASSES[color],
				className,
			)}
		/>
	);
}

/**
 * The Labels from `labels` whose ids are in `ids`, in the Board's order
 * (by name), as chips; nothing when there are none. Spans only, so it can
 * sit inside a Card's button. The row can shrink below its chips' full
 * width (`min-w-0 max-w-full`), so a long name ends in "…" instead of
 * widening a flex row such as a dialog's Labels row.
 */
export function LabelChips({
	labels,
	ids,
	className,
}: {
	labels: ReadonlyArray<LabelView>;
	ids: ReadonlyArray<string>;
	className?: string;
}) {
	const carried = labels.filter((label) => ids.includes(label.id));
	if (carried.length === 0) return null;
	return (
		<span className={cn("flex min-w-0 max-w-full flex-wrap gap-1", className)}>
			{carried.map((label) => (
				<LabelChip key={label.id} label={label} />
			))}
		</span>
	);
}
