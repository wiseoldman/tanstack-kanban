import { PlusIcon } from "lucide-react";

import { Button } from "#/components/ui/button";

/**
 * Add card, at the bottom of a Column: opens the New card dialog. The Board
 * finds it by `data-add-card-to` to give focus back when that closes.
 */
export function AddCard({
	columnId,
	onClick,
}: {
	columnId: string;
	onClick: () => void;
}) {
	return (
		<Button
			variant="ghost"
			data-add-card-to={columnId}
			className="w-full justify-start text-muted-foreground"
			onClick={onClick}
		>
			<PlusIcon aria-hidden="true" />
			Add card
		</Button>
	);
}
