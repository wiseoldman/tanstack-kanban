import { useEffect, useRef } from "react";

import { Tabs, TabsList, TabsTrigger } from "#/components/ui/tabs";
import { cn } from "#/lib/utils";

import type { Column } from "./schema";

type ColumnView = Pick<Column, "id" | "name">;

/** A number of Cards as it is read out: "1 card", "3 cards". */
function cardCountText(count: number): string {
	return `${count} ${count === 1 ? "card" : "cards"}`;
}

/**
 * A Column's number of Cards, shown small after its name. Only the number
 * shows; assistive technology reads it as "3 cards", from `cardCountText`.
 * With `describes`, that text is a hidden element with this id, for the
 * element around the count to point at with `aria-describedby`; without
 * it, the text sits in the count itself, read out in place.
 */
export function CardCount({
	count,
	describes,
	className,
}: {
	count: number;
	describes?: string;
	className?: string;
}) {
	return (
		<span
			className={cn(
				// relative: the sr-only text is placed absolutely, and in a Column
				// scrolled out of sight it would otherwise widen the page.
				"relative shrink-0 rounded-full bg-muted px-1 font-medium text-muted-foreground text-xs tabular-nums",
				className,
			)}
		>
			<span aria-hidden="true">{count}</span>
			{describes === undefined ? (
				<span className="sr-only">{cardCountText(count)}</span>
			) : (
				<span id={describes} hidden>
					{cardCountText(count)}
				</span>
			)}
		</span>
	);
}

/**
 * A row of Column tabs, shown below tablet width only: picking one calls
 * `onSelect`, and the `selected` Column's tab shows as selected. Each tab
 * points (`aria-controls`) at its Column's element, `panelId(columnId)`,
 * and shows the Column's number of Cards from `cardCounts` after its name.
 * The tab's name stays the Column's name; the count is its description.
 */
export function ColumnTabs({
	columns,
	cardCounts,
	selected,
	onSelect,
	panelId,
}: {
	columns: ReadonlyArray<ColumnView>;
	/** Each Column's number of Cards, by its id; a Column missing has 0. */
	cardCounts: ReadonlyMap<string, number>;
	selected: string | undefined;
	onSelect: (columnId: string) => void;
	panelId: (columnId: string) => string;
}) {
	const listRef = useRef<HTMLDivElement>(null);

	// Keep the selected tab in sight when the tabs scroll sideways. Only the
	// tabs scroll: scrollIntoView would scroll the page too.
	useEffect(() => {
		const tabs = listRef.current;
		const tab = tabs?.querySelector<HTMLElement>('[data-state="active"]');
		if (!tabs || !tab || selected === undefined) return;
		if (tab.offsetLeft < tabs.scrollLeft) {
			tabs.scrollLeft = tab.offsetLeft;
		} else if (
			tab.offsetLeft + tab.offsetWidth >
			tabs.scrollLeft + tabs.clientWidth
		) {
			tabs.scrollLeft = tab.offsetLeft + tab.offsetWidth - tabs.clientWidth;
		}
	}, [selected]);

	if (columns.length === 0) return null;
	return (
		<Tabs
			value={selected}
			onValueChange={onSelect}
			className="px-4 pb-3 md:hidden"
		>
			<TabsList
				ref={listRef}
				aria-label="Jump to column"
				// relative: the tabs' offsetLeft counts from here. Scroll sideways
				// only: overflow-x auto alone would let the row scroll vertically.
				className="relative w-full justify-start overflow-x-auto overflow-y-hidden"
			>
				{columns.map((column) => {
					// The count's text, which describes the tab.
					const countId = `${panelId(column.id)}-count`;
					return (
						<TabsTrigger
							key={column.id}
							value={column.id}
							aria-controls={panelId(column.id)}
							aria-describedby={countId}
							// The tab's ::after is the underline of the `line` style, unused
							// here; it hangs below the tab and made the row 1px too tall.
							className="flex-none after:hidden"
						>
							{/* On one baseline, so the smaller number doesn't look raised. */}
							<span className="flex items-baseline gap-0.5">
								{column.name}
								<CardCount
									count={cardCounts.get(column.id) ?? 0}
									describes={countId}
								/>
							</span>
						</TabsTrigger>
					);
				})}
			</TabsList>
		</Tabs>
	);
}
