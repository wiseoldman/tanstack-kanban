import { Link } from "@tanstack/react-router";
import {
	EllipsisIcon,
	LinkIcon,
	Maximize2Icon,
	Trash2Icon,
} from "lucide-react";
import { type ComponentProps, type MouseEvent, useRef, useState } from "react";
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

/**
 * A Card's ⋯ menu, in its dialog and on its page: Open full page (only in the
 * dialog, given `onOpenPage`), Copy link and Delete card.
 */
export function CardMenu({
	title,
	identifier,
	boardId,
	onOpenPage,
	onDelete,
	className,
}: {
	title: string;
	/** Without it and `boardId` there is no page to open or link to. */
	identifier?: string | null;
	/** The Card's Board; none on a Template. */
	boardId?: string;
	/**
	 * Offers Open full page. Called on a click, before it opens the page:
	 * `preventDefault` stops that.
	 */
	onOpenPage?: (event: MouseEvent) => void;
	/** Called once the User has confirmed. */
	onDelete: () => void;
	/** For the button. */
	className?: string;
}) {
	const [open, setOpen] = useState(false);
	const [confirming, setConfirming] = useState(false);
	const button = useRef<HTMLButtonElement>(null);
	return (
		<>
			<DropdownMenu open={open} onOpenChange={setOpen}>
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
							{onOpenPage && (
								<DropdownMenuItem asChild className="pointer-coarse:py-2">
									<CardPageLink
										boardId={boardId}
										identifier={identifier}
										// The menu closes by itself only on a click that goes on.
										onClick={(event) => {
											onOpenPage(event);
											if (event.defaultPrevented) setOpen(false);
										}}
										onAuxClick={(event) => {
											if (event.button === 1) setOpen(false);
										}}
									>
										<Maximize2Icon aria-hidden="true" />
										Open full page
									</CardPageLink>
								</DropdownMenuItem>
							)}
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
 * A link from the Card dialog to the Card's page. It replaces the dialog's
 * history entry, so Back goes to the Board and never opens the Card again.
 */
export function CardPageLink({
	boardId,
	identifier,
	...props
}: ComponentProps<"a"> & { boardId: string; identifier: string }) {
	return (
		<Link
			to="/boards/$boardId/cards/$card"
			params={{ boardId, card: identifier }}
			replace
			{...props}
		/>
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
