import { EllipsisIcon, LinkIcon, Trash2Icon } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "#/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu";
import { ConfirmDelete } from "#/features/board/ConfirmDelete";

import { cardLink } from "./card-identifier";

/** A Card's ⋯ menu, in its dialog and on its page: Copy link and Delete card. */
export function CardMenu({
	title,
	identifier,
	boardId,
	onDelete,
	className,
}: {
	title: string;
	/** Without it and `boardId` there is no link to copy. */
	identifier?: string | null;
	/** The Card's Board; none on a Template. */
	boardId?: string;
	/** Called once the User has confirmed. */
	onDelete: () => void;
	/** For the button. */
	className?: string;
}) {
	const [confirming, setConfirming] = useState(false);
	const button = useRef<HTMLButtonElement>(null);
	return (
		<>
			<DropdownMenu>
				<DropdownMenuTrigger asChild>
					<Button
						ref={button}
						variant="ghost"
						size="icon-sm"
						aria-label="Card actions"
						className={className}
					>
						<EllipsisIcon aria-hidden="true" />
					</Button>
				</DropdownMenuTrigger>
				<DropdownMenuContent
					align="end"
					className="w-auto min-w-36"
					onCloseAutoFocus={(event) => {
						// The dialog it opened takes focus instead.
						if (confirming) event.preventDefault();
					}}
				>
					{identifier && boardId && (
						<>
							<DropdownMenuItem
								className="pointer-coarse:py-2"
								onSelect={() => void copyLink(boardId, identifier)}
							>
								<LinkIcon aria-hidden="true" />
								Copy link
							</DropdownMenuItem>
							<DropdownMenuSeparator />
						</>
					)}
					<DropdownMenuItem
						variant="destructive"
						className="pointer-coarse:py-2"
						onSelect={() => setConfirming(true)}
					>
						<Trash2Icon aria-hidden="true" />
						Delete card
					</DropdownMenuItem>
				</DropdownMenuContent>
			</DropdownMenu>
			<ConfirmDelete
				open={confirming}
				onOpenChange={setConfirming}
				onCloseAutoFocus={(event) => {
					event.preventDefault();
					button.current?.focus();
				}}
				title="Delete this card?"
				description={`“${title}” is deleted for good. This can't be undone.`}
				onConfirm={onDelete}
			/>
		</>
	);
}

/**
 * Copies the address of the Card's page, and confirms it with a toast.
 */
async function copyLink(boardId: string, identifier: string) {
	try {
		await navigator.clipboard.writeText(
			cardLink(window.location.origin, boardId, identifier),
		);
		toast.success("Link copied");
	} catch {
		toast.error("Couldn't copy the link. Try again.");
	}
}
