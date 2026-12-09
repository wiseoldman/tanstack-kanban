import { and, eq, inArray, or, type SQL, sql } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";

// Relative `.ts` imports so Node can load this file directly, like the
// queries that use it.
import type { Db } from "../../db.ts";
import { template } from "../templates/schema.ts";
import { board } from "./schema.ts";

/**
 * What Columns and Labels belong to: one Board or one Template, by id. The
 * keys are the columns' own, so `{ ...holder }` fills one in on insert.
 */
export type Holder = { boardId: string } | { templateId: string };

/**
 * The Holder a server function's caller named: `templateId` when given,
 * otherwise `boardId`, each as a string.
 */
export function holderInput({
	boardId,
	templateId,
}: {
	boardId?: unknown;
	templateId?: unknown;
}): Holder {
	return templateId !== undefined
		? { templateId: String(templateId) }
		: { boardId: String(boardId) };
}

/** A table whose rows belong to a Board or a Template: Columns and Labels. */
interface HeldBy {
	boardId: PgColumn;
	templateId: PgColumn;
}

/** The Holder of a Column or Label row. */
export function holderOf(row: {
	boardId: string | null;
	templateId: string | null;
}): Holder {
	if (row.boardId !== null) return { boardId: row.boardId };
	if (row.templateId !== null) return { templateId: row.templateId };
	throw new Error("A row belongs to neither a Board nor a Template");
}

/** The Holder's id, whichever kind it is. */
export function holderId(holder: Holder): string {
	return "boardId" in holder ? holder.boardId : holder.templateId;
}

/** Rows of `table` that belong to `holder`. */
export function heldBy(table: HeldBy, holder: Holder): SQL {
	return "boardId" in holder
		? eq(table.boardId, holder.boardId)
		: eq(table.templateId, holder.templateId);
}

/** Rows of `table` on one of the User's Boards or Templates. */
export function ownedBy(table: HeldBy, ownerId: string): SQL {
	return or(
		inArray(
			table.boardId,
			sql`(select ${board.id} from ${board} where ${board.ownerId} = ${ownerId})`,
		),
		inArray(
			table.templateId,
			sql`(select ${template.id} from ${template} where ${template.ownerId} = ${ownerId})`,
		),
	) as SQL;
}

/** True when the Board or Template is the User's. */
export async function ownsHolder(
	db: Db,
	ownerId: string,
	holder: Holder,
): Promise<boolean> {
	// The id comes from the URL: anything but a UUID would make Postgres throw.
	if (!isUuid(holderId(holder))) return false;
	const found =
		"boardId" in holder
			? await db
					.select({ id: board.id })
					.from(board)
					.where(and(eq(board.id, holder.boardId), eq(board.ownerId, ownerId)))
			: await db
					.select({ id: template.id })
					.from(template)
					.where(
						and(
							eq(template.id, holder.templateId),
							eq(template.ownerId, ownerId),
						),
					);
	return found.length > 0;
}

/** True for a UUID: anything else as an id would make Postgres throw. */
export function isUuid(id: string): boolean {
	return UUID.test(id);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
