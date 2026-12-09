// The known fake data: local PGlite, e2e and Neon `test` all get it from
// here, through `pnpm db:seed` (scripts/db-seed.ts). Previews inherit it by
// branching from test. Never run against production.
import type { Db } from "../src/db.ts";
import { board } from "../src/features/board/schema.ts";

// Fixed ids make the seed idempotent: a second run finds every row already
// there and inserts nothing. A seed row deleted by hand comes back on the
// next run, which is why test is seeded only when it is reset.
const BOARDS = [
	{ id: "00000000-0000-4000-8000-000000000001", name: "Getting started" },
	{ id: "00000000-0000-4000-8000-000000000002", name: "Home renovation" },
	{ id: "00000000-0000-4000-8000-000000000003", name: "Product launch" },
];

/**
 * Inserts the seed Boards that are missing, leaves every other row alone,
 * and says how many it inserted.
 */
export async function seed(db: Db): Promise<number> {
	const inserted = await db
		.insert(board)
		.values(BOARDS)
		.onConflictDoNothing({ target: board.id })
		.returning({ id: board.id });
	return inserted.length;
}
