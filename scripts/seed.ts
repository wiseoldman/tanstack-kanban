// The known fake data: local PGlite, e2e and Neon `test` all get it from
// here, through `pnpm db:seed` (scripts/db-seed.ts). Previews inherit it by
// branching from test. Never run against production.
import type { Db } from "../src/db.ts";
import { user } from "../src/features/auth/schema.ts";
import { board } from "../src/features/board/schema.ts";

/**
 * The User who owns the seed Boards. Sign in as them with a magic link to
 * this address (locally the link is in GET /api/dev/outbox), or as any new
 * address to start with no Boards.
 */
export const SEED_USER = {
	id: "seed-user",
	name: "Seed User",
	email: "seed@example.test",
	emailVerified: true,
};

// Fixed ids make the seed idempotent: a second run finds every row already
// there and inserts nothing. A seed row deleted by hand comes back on the
// next run, which is why test is seeded only when it is reset.
const BOARDS = [
	{ id: "00000000-0000-4000-8000-000000000001", name: "Getting started" },
	{ id: "00000000-0000-4000-8000-000000000002", name: "Home renovation" },
	{ id: "00000000-0000-4000-8000-000000000003", name: "Product launch" },
].map((b) => ({ ...b, ownerId: SEED_USER.id }));

/**
 * Inserts the seed User and the seed Boards that are missing, leaves every
 * other row alone, and says how many Boards it inserted.
 */
export async function seed(db: Db): Promise<number> {
	await db
		.insert(user)
		.values(SEED_USER)
		.onConflictDoNothing({ target: user.id });
	const inserted = await db
		.insert(board)
		.values(BOARDS)
		.onConflictDoNothing({ target: board.id })
		.returning({ id: board.id });
	return inserted.length;
}
