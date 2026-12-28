import { EllipsisIcon, PencilIcon, Trash2Icon } from "lucide-react";
import type { Ref } from "react";

import { Button } from "#/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu";

/** A comment's ⋯ menu: Edit and Delete. */
export function CommentMenu({
	onEdit,
	onDelete,
	ref,
}: {
	onEdit: () => void;
	/** Asks first, so it doesn't delete yet. */
	onDelete: () => void;
	/** The ⋯ button. */
	ref: Ref<HTMLButtonElement>;
}) {
	return (
		<DropdownMenu>
			<DropdownMenuTrigger asChild>
				<Button
					ref={ref}
					variant="ghost"
					size="icon-xs"
					aria-label="Comment actions"
					// Bigger to a finger than it looks.
					className="relative shrink-0 text-muted-foreground pointer-coarse:after:absolute pointer-coarse:after:-inset-2"
				>
					<EllipsisIcon aria-hidden="true" />
				</Button>
			</DropdownMenuTrigger>
			<DropdownMenuContent align="end" className="w-auto min-w-32">
				<DropdownMenuItem className="pointer-coarse:py-2" onSelect={onEdit}>
					<PencilIcon aria-hidden="true" />
					Edit
				</DropdownMenuItem>
				<DropdownMenuItem
					variant="destructive"
					className="pointer-coarse:py-2"
					onSelect={onDelete}
				>
					<Trash2Icon aria-hidden="true" />
					Delete
				</DropdownMenuItem>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
