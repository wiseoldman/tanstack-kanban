import { Trash2Icon } from "lucide-react";
import { toast } from "sonner";

import { Button } from "#/components/ui/button";

import { AddColumn } from "./AddColumn";
import { BOARD_NAME_MAX_LENGTH } from "./board-name";
import { ColumnList } from "./ColumnList";
import { ConfirmDelete } from "./ConfirmDelete";
import { InlineName } from "./InlineName";
import type { Board, Column } from "./schema";
import { useColumnOrder } from "./use-column-order";

/**
 * What the board view can change. Each resolves once the change is saved and
 * the page's data reloaded; a rejection means it wasn't saved.
 */
export interface BoardActions {
	renameBoard: (name: string) => Promise<void>;
	/** Deletes the Board for good; the caller then leaves the page. */
	deleteBoard: () => Promise<void>;
	addColumn: (name: string) => Promise<void>;
	renameColumn: (columnId: string, name: string) => Promise<void>;
	deleteColumn: (columnId: string) => Promise<void>;
	moveColumn: (columnId: string, toIndex: number) => Promise<void>;
}

/**
 * `/boards/<id>`: the Board's name, which renames on click, Delete board, and
 * its Columns side by side to add, rename, delete and drag into order.
 */
export function BoardPage({
	board,
	columns,
	actions,
}: {
	board: Pick<Board, "name">;
	columns: ReadonlyArray<Pick<Column, "id" | "name">>;
	actions: BoardActions;
}) {
	const order = useColumnOrder(columns, actions.moveColumn, () =>
		toast.error("Couldn't move the column, so it's back where it was."),
	);

	function deleteBoard() {
		actions
			.deleteBoard()
			.catch(() => toast.error("Couldn't delete the board. Try again."));
	}

	function deleteColumn(columnId: string) {
		actions
			.deleteColumn(columnId)
			.catch(() => toast.error("Couldn't delete the column. Try again."));
	}

	return (
		<div className="flex min-h-0 w-full flex-1 flex-col">
			<header className="flex items-center gap-4 px-4 py-6 md:px-8 md:py-8">
				<h1 className="min-w-0 flex-1 font-bold text-2xl tracking-tight md:text-3xl">
					<InlineName
						name={board.name}
						label="Board name"
						maxLength={BOARD_NAME_MAX_LENGTH}
						onRename={actions.renameBoard}
					/>
				</h1>
				<ConfirmDelete
					title="Delete this board?"
					description={`“${board.name}” and all its columns are deleted for good. This can't be undone.`}
					onConfirm={deleteBoard}
					trigger={
						<Button variant="outline">
							<Trash2Icon aria-hidden="true" />
							Delete board
						</Button>
					}
				/>
			</header>
			{order.columns.length === 0 && (
				<p className="px-4 pb-4 text-muted-foreground md:px-8">
					No columns yet.
				</p>
			)}
			<ColumnList
				columns={order.columns}
				onMove={(columnId, toIndex) => void order.move(columnId, toIndex)}
				onRename={actions.renameColumn}
				onDelete={deleteColumn}
			>
				<AddColumn onAdd={actions.addColumn} />
			</ColumnList>
		</div>
	);
}

/** A missing Board, or another User's: the two look the same. */
export function BoardNotFound() {
	return (
		<div className="mx-auto w-full max-w-3xl px-4 py-8 md:py-16">
			<h1 className="font-bold text-3xl tracking-tight md:text-4xl">
				Board not found
			</h1>
			<p className="mt-4 text-muted-foreground">
				It doesn't exist, or it isn't yours.
			</p>
		</div>
	);
}
