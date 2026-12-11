import { useEffect, useRef } from "react";

import { Tabs, TabsList, TabsTrigger } from "#/components/ui/tabs";

import type { Column } from "./schema";

type ColumnView = Pick<Column, "id" | "name">;

/**
 * A row of Column tabs, shown below tablet width only: picking one calls
 * `onSelect`, and the `selected` Column's tab shows as selected. Each tab
 * points (`aria-controls`) at its Column's element, `panelId(columnId)`.
 */
export function ColumnTabs({
	columns,
	selected,
	onSelect,
	panelId,
}: {
	columns: ReadonlyArray<ColumnView>;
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
				{columns.map((column) => (
					<TabsTrigger
						key={column.id}
						value={column.id}
						aria-controls={panelId(column.id)}
						// The tab's ::after is the underline of the `line` style, unused
						// here; it hangs below the tab and made the row 1px too tall.
						className="flex-none after:hidden"
					>
						{column.name}
					</TabsTrigger>
				))}
			</TabsList>
		</Tabs>
	);
}
