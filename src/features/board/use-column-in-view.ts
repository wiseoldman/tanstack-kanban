import { useRef, useState } from "react";

import { columnInView } from "./column-in-view";
import type { Column } from "./schema";

/**
 * Which Column is in view in the Columns list on a phone. Spread `listProps`
 * on the list, whose children are the Columns in order: `selected` follows
 * the User's swipes, and `jumpTo` swipes the list to a Column. `selected` is
 * the first Column until the list scrolls.
 *
 * While a jump scrolls past other Columns, `selected` stays on the one
 * jumped to; it follows the scrolling again once that Column is reached, or
 * as soon as the User touches or wheels the list themselves.
 */
export function useColumnInView(columns: ReadonlyArray<Pick<Column, "id">>) {
	const listRef = useRef<HTMLOListElement>(null);
	const [picked, setPickedState] = useState<string>();
	/** `picked` as last set, before React renders it. */
	const pickedNow = useRef<string>(undefined);
	/** The Column a jump is scrolling to, until it gets there. */
	const jumpingTo = useRef<string>(undefined);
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
		jumpingTo.current = columnId;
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
		if (!column) return;
		if (jumpingTo.current !== undefined) {
			// Passing other Columns on the way: keep the jump's tab selected.
			if (column.id !== jumpingTo.current) return;
			jumpingTo.current = undefined;
		}
		setPicked(column.id);
	}

	/** The User scrolls the list themselves: follow them, not a jump. */
	function takeOver() {
		jumpingTo.current = undefined;
	}

	return {
		listProps: {
			ref: listRef,
			onScroll,
			onTouchStart: takeOver,
			onWheel: takeOver,
		},
		selected,
		jumpTo,
	};
}
