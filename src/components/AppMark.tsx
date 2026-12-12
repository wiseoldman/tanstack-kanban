import { cn } from "#/lib/utils";

/**
 * The app's mark: the favicon's three bars of falling height, one per
 * Column. Decorative, so it stays out of the accessibility tree; the caller
 * puts the product name beside it and sizes it (e.g. `size-6`).
 *
 * The bars keep the favicon's colours in both themes. The tile behind them
 * follows the theme: the text colour in light (dark, as in the favicon,
 * though grey rather than its slate), and the raised card surface with a
 * border in dark, where the text colour would turn near-white.
 */
export function AppMark({ className }: { className?: string }) {
	return (
		<svg
			data-slot="app-mark"
			aria-hidden="true"
			focusable="false"
			viewBox="0 0 32 32"
			className={cn("shrink-0", className)}
		>
			{/* Inset by half the stroke, so dark mode's border isn't clipped. */}
			<rect
				x="0.5"
				y="0.5"
				width="31"
				height="31"
				rx="5.5"
				className="fill-foreground dark:fill-card dark:stroke-border"
				strokeWidth="1"
			/>
			<rect x="5" y="6" width="6" height="20" rx="1.5" fill="#38bdf8" />
			<rect x="13" y="6" width="6" height="14" rx="1.5" fill="#a78bfa" />
			<rect x="21" y="6" width="6" height="9" rx="1.5" fill="#34d399" />
		</svg>
	);
}
