import { ChevronDownIcon } from "lucide-react";

import { Button } from "#/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu";

/**
 * A small button with the name of the Column a Card is in, or will go to,
 * that lists the Board's Columns to pick another. A name too long for its row
 * is cut off on the button, not in the list. `asValue` drops its border, for
 * the Card dialog's side panel.
 */
export function ColumnPicker({
	columnId,
	columns,
	onChange,
	asValue = false,
}: {
	columnId: string;
	/** The Board's Columns, in order. */
	columns: ReadonlyArray<{ id: string; name: string }>;
	onChange: (columnId: string) => void;
	asValue?: boolean;
}) {
	// Deleted meanwhile, elsewhere: ask for another.
	const name =
		columns.find((column) => column.id === columnId)?.name ?? "Pick a column";

	return (
		<DropdownMenu>
			<DropdownMenuTrigger asChild>
				<Button
					type="button"
					variant={asValue ? "ghost" : "outline"}
					size="sm"
					aria-label={`Column: ${name}`}
					className="min-w-0 max-w-full"
				>
					<span className="truncate">{name}</span>
					<ChevronDownIcon
						aria-hidden="true"
						className="text-muted-foreground"
					/>
				</Button>
			</DropdownMenuTrigger>
			<DropdownMenuContent className="w-auto max-w-(--radix-dropdown-menu-content-available-width)">
				<DropdownMenuRadioGroup value={columnId} onValueChange={onChange}>
					{columns.map((column) => (
						<DropdownMenuRadioItem
							key={column.id}
							value={column.id}
							className="wrap-anywhere pointer-coarse:py-2"
						>
							{column.name}
						</DropdownMenuRadioItem>
					))}
				</DropdownMenuRadioGroup>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
