import { type SQL, sql } from "drizzle-orm";

// Relative `.ts` imports so Node can load this file directly, like the Card
// and Label queries that use it.
import type { ActivityKind } from "./activity-line.ts";
import { cardActivity } from "./schema.ts";

/** One change to a Card, in SQL terms: columns or subqueries of the statement. */
interface Change {
	kind: ActivityKind;
	cardId: SQL;
	from?: SQL;
	to?: SQL;
	/** The rows that hold the change, as SQL's from clause names them. */
	source: SQL;
	/** Only where this holds was anything changed, on a Board's Card. */
	where: SQL;
}

/**
 * The insert that records what changed on a Card, to put in a CTE of the
 * statement that makes the change. Neon over HTTP has no transactions, but
 * Postgres runs one statement as a whole, so neither is saved without the
 * other.
 */
export function recordActivity(
	userId: string,
	changes: [Change, ...Change[]],
): SQL {
	const none = sql`null`;
	const rows = changes.map(
		({ kind, cardId, from = none, to = none, source, where }) =>
			sql`select ${cardId}, ${userId}::text, ${kind}::text, ${from}::text, ${to}::text from ${source} where ${where}`,
	);
	return sql`insert into ${cardActivity} (card_id, user_id, kind, from_value, to_value) ${sql.join(rows, sql` union all `)}`;
}
