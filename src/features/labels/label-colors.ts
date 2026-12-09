import type { LabelColor } from "./label-text";

// Whole class names, so Tailwind finds them when it scans this file.

/** A Label chip's background and text, light and dark. */
export const CHIP_CLASSES: Record<LabelColor, string> = {
	teal: "bg-teal-100 text-teal-900 dark:bg-teal-900/60 dark:text-teal-100",
	green: "bg-green-100 text-green-900 dark:bg-green-900/60 dark:text-green-100",
	blue: "bg-blue-100 text-blue-900 dark:bg-blue-900/60 dark:text-blue-100",
	purple:
		"bg-purple-100 text-purple-900 dark:bg-purple-900/60 dark:text-purple-100",
	yellow:
		"bg-yellow-100 text-yellow-900 dark:bg-yellow-900/60 dark:text-yellow-100",
	orange:
		"bg-orange-100 text-orange-900 dark:bg-orange-900/60 dark:text-orange-100",
	red: "bg-red-100 text-red-900 dark:bg-red-900/60 dark:text-red-100",
	pink: "bg-pink-100 text-pink-900 dark:bg-pink-900/60 dark:text-pink-100",
};

/** A solid dot of the colour, for swatches. */
export const SWATCH_CLASSES: Record<LabelColor, string> = {
	teal: "bg-teal-500",
	green: "bg-green-500",
	blue: "bg-blue-500",
	purple: "bg-purple-500",
	yellow: "bg-yellow-400",
	orange: "bg-orange-500",
	red: "bg-red-500",
	pink: "bg-pink-500",
};

/** "teal" → "Teal", for menus and screen readers. */
export function colorName(color: LabelColor): string {
	return color[0]?.toUpperCase() + color.slice(1);
}
