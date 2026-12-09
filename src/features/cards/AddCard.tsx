import { PlusIcon } from "lucide-react";

import { Button } from "#/components/ui/button";

/** Add card, at the bottom of a Column: opens the New card dialog. */
export function AddCard({ onClick }: { onClick: () => void }) {
	return (
		<Button
			variant="ghost"
			className="w-full justify-start text-muted-foreground"
			onClick={onClick}
		>
			<PlusIcon aria-hidden="true" />
			Add card
		</Button>
	);
}
