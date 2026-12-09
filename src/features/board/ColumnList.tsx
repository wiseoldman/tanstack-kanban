import {
	type Announcements,
	closestCenter,
	DndContext,
	type DragEndEvent,
	KeyboardSensor,
	PointerSensor,
	useSensor,
	useSensors,
} from "@dnd-kit/core";
import {
	horizontalListSortingStrategy,
	SortableContext,
	sortableKeyboardCoordinates,
	useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVerticalIcon, Trash2Icon } from "lucide-react";
import { type ReactNode, useId } from "react";

import { Button } from "#/components/ui/button";
import { cn } from "#/lib/utils";

import { COLUMN_NAME_MAX_LENGTH } from "./board-name";
import { ConfirmDelete } from "./ConfirmDelete";
import { InlineName } from "./InlineName";
import type { Column } from "./schema";

type ColumnView = Pick<Column, "id" | "name">;

/**
 * The Board's Columns side by side, in the order given, scrolling sideways
 * when they don't fit. Each one drags by its handle, with a mouse, touch or
 * the keyboard (Space to pick up, arrows to move, Space to drop), and a drop
 * calls `onMove` with the Column's new index.
 */
export function ColumnList({
	columns,
	onMove,
	onRename,
	onDelete,
	children,
}: {
	columns: ReadonlyArray<ColumnView>;
	onMove: (columnId: string, toIndex: number) => void;
	onRename: (columnId: string, name: string) => Promise<void>;
	onDelete: (columnId: string) => void;
	/** After the last Column: Add column. */
	children?: ReactNode;
}) {
	// A stable id, so the server and the browser render the same aria ids.
	const id = useId();
	const sensors = useSensors(
		// A few pixels of movement before a drag starts, so a click on the
		// handle stays a click. Pointer events cover mouse, touch and pen.
		useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
		useSensor(KeyboardSensor, {
			coordinateGetter: sortableKeyboardCoordinates,
		}),
	);
	const nameOf = (columnId: string | number) =>
		columns.find((column) => column.id === columnId)?.name ?? "column";
	const positionOf = (columnId: string | number) =>
		columns.findIndex((column) => column.id === columnId) + 1;

	const announcements: Announcements = {
		onDragStart: ({ active }) =>
			`Picked up column ${nameOf(active.id)}, position ${positionOf(active.id)} of ${columns.length}.`,
		onDragOver: ({ active, over }) =>
			over
				? `Column ${nameOf(active.id)} is over position ${positionOf(over.id)} of ${columns.length}.`
				: undefined,
		onDragEnd: ({ active, over }) =>
			over
				? `Dropped column ${nameOf(active.id)} at position ${positionOf(over.id)} of ${columns.length}.`
				: `Dropped column ${nameOf(active.id)}.`,
		onDragCancel: ({ active }) =>
			`Moving column ${nameOf(active.id)} was cancelled.`,
	};

	function onDragEnd({ active, over }: DragEndEvent) {
		if (!over || active.id === over.id) return;
		const toIndex = columns.findIndex((column) => column.id === over.id);
		if (toIndex >= 0) onMove(String(active.id), toIndex);
	}

	return (
		<DndContext
			id={id}
			sensors={sensors}
			collisionDetection={closestCenter}
			onDragEnd={onDragEnd}
			accessibility={{ announcements }}
		>
			<SortableContext
				items={columns.map((column) => column.id)}
				strategy={horizontalListSortingStrategy}
			>
				<ol
					aria-label="Columns"
					className="flex flex-1 items-start gap-4 overflow-x-auto px-4 pb-4 md:px-8"
				>
					{columns.map((column) => (
						<ColumnPanel
							key={column.id}
							column={column}
							onRename={(name) => onRename(column.id, name)}
							onDelete={() => onDelete(column.id)}
						/>
					))}
					<li className="shrink-0 list-none">{children}</li>
				</ol>
			</SortableContext>
		</DndContext>
	);
}

function ColumnPanel({
	column,
	onRename,
	onDelete,
}: {
	column: ColumnView;
	onRename: (name: string) => Promise<void>;
	onDelete: () => void;
}) {
	const {
		attributes,
		listeners,
		setNodeRef,
		setActivatorNodeRef,
		transform,
		transition,
		isDragging,
	} = useSortable({ id: column.id });

	return (
		<li
			ref={setNodeRef}
			style={{ transform: CSS.Translate.toString(transform), transition }}
			className={cn(
				"flex min-h-32 w-64 shrink-0 list-none flex-col rounded-lg border bg-muted/50 md:w-72",
				isDragging && "z-10 opacity-80 shadow-lg",
			)}
		>
			<div className="flex items-center gap-1 p-2">
				<button
					ref={setActivatorNodeRef}
					type="button"
					aria-label={`Move column ${column.name}`}
					className="flex size-7 shrink-0 cursor-grab touch-none items-center justify-center rounded-md text-muted-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring active:cursor-grabbing"
					{...attributes}
					{...listeners}
				>
					<GripVerticalIcon aria-hidden="true" className="size-4" />
				</button>
				<h2 className="min-w-0 flex-1 font-semibold text-sm">
					<InlineName
						name={column.name}
						label="Column name"
						maxLength={COLUMN_NAME_MAX_LENGTH}
						onRename={onRename}
						className="w-full"
					/>
				</h2>
				<ConfirmDelete
					title={`Delete the column “${column.name}”?`}
					description="The column and its cards are deleted for good."
					onConfirm={onDelete}
					trigger={
						<Button
							variant="ghost"
							size="icon-sm"
							aria-label={`Delete column ${column.name}`}
						>
							<Trash2Icon aria-hidden="true" />
						</Button>
					}
				/>
			</div>
		</li>
	);
}
