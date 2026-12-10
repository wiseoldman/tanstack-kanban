import { useEffect, useRef, useState } from "react";

import { Tabs, TabsList, TabsTrigger } from "#/components/ui/tabs";

import { columnInView } from "./column-in-view";
import type { Column } from "./schema";

type ColumnView = Pick<Column, "id" | "name">;

/**
 * Which Column is in view in the Columns list on a phone. Put `listRef` and
 * `onScroll` on the list, whose children are the Columns in order: `selected`
 * follows the User's swipes, and `jumpTo` swipes the list to a Column.
 * `selected` is the first Column until the list scrolls.
 */
export function useColumnInView(columns: ReadonlyArray<ColumnView>) {
	const listRef = useRef<HTMLOListElement>(null);
	const [picked, setPickedState] = useState<string>();
	/** `picked` as last set, before React renders it. */
	const pickedNow = useRef<string>(undefined);
	function setPicked(columnId: string) {
		pickedNow.current = columnId;
		setPickedState(columnId);
	}
	const selected = columns.some((column) => column.id === picked)
		? picked
		: columns[0]?.id;

	function jumpTo(columnId: string) {
		// A tap picks a tab twice, on press and on focus, before it renders.
		if (pickedNow.current === columnId) return;
		setPicked(columnId);
		const index = columns.findIndex((column) => column.id === columnId);
		listRef.current?.children[index]?.scrollIntoView({
			behavior: "smooth",
			block: "nearest",
			inline: "start",
		});
	}

	function onScroll() {
		const list = listRef.current;
		if (!list) return;
		const listLeft = list.getBoundingClientRect().left;
		const padding =
			Number.parseFloat(getComputedStyle(list).scrollPaddingLeft) || 0;
		const index = columnInView({
			snapPoints: [...list.children].map(
				(column) =>
					column.getBoundingClientRect().left -
					listLeft +
					list.scrollLeft -
					padding,
			),
			scrollLeft: list.scrollLeft,
			maxScrollLeft: list.scrollWidth - list.clientWidth,
		});
		const column = columns[index];
		if (column) setPicked(column.id);
	}

	return { listRef, onScroll, selected, jumpTo };
}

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
				// relative: the tabs' offsetLeft counts from here.
				className="relative w-full justify-start overflow-x-auto"
			>
				{columns.map((column) => (
					<TabsTrigger
						key={column.id}
						value={column.id}
						aria-controls={panelId(column.id)}
						className="flex-none"
					>
						{column.name}
					</TabsTrigger>
				))}
			</TabsList>
		</Tabs>
	);
}
