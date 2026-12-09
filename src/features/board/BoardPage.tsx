import type { Board } from "./schema";

// `/boards/<id>` for now: the board view ticket builds the real page.

/** One of the User's Boards, by name. */
export function BoardPage({ board }: { board: Pick<Board, "name"> }) {
	return (
		<main className="mx-auto w-full max-w-3xl px-4 py-8 md:py-16">
			<h1 className="font-bold text-3xl tracking-tight md:text-4xl">
				{board.name}
			</h1>
		</main>
	);
}

/** A missing Board, or another User's: the two look the same. */
export function BoardNotFound() {
	return (
		<main className="mx-auto w-full max-w-3xl px-4 py-8 md:py-16">
			<h1 className="font-bold text-3xl tracking-tight md:text-4xl">
				Board not found
			</h1>
			<p className="mt-4 text-muted-foreground">
				It doesn't exist, or it isn't yours.
			</p>
		</main>
	);
}
