// Relative `.ts` imports so Node can load this file directly, like the
// queries it reads with (Make template copies through it).
import type { Db } from "../../db.ts";
import { listCards } from "../cards/queries.ts";
import { listCardLabels, listLabels } from "../labels/queries.ts";
import type { Holder } from "./holder.ts";
import { listColumns } from "./queries.ts";

/**
 * What the board view shows of one of the User's Boards or Templates: its
 * Columns in order, its Cards (Column by Column, in order, each with the
 * ids of the Labels it carries) and its Labels by name. The caller checks
 * that it is the User's; another User's reads as empty.
 */
export async function readView(db: Db, ownerId: string, holder: Holder) {
	const [columns, cards, labels, cardLabels] = await Promise.all([
		listColumns(db, ownerId, holder),
		listCards(db, ownerId, holder),
		listLabels(db, ownerId, holder),
		listCardLabels(db, ownerId, holder),
	]);
	const labelIds = new Map<string, string[]>();
	for (const { cardId, labelId } of cardLabels) {
		labelIds.set(cardId, [...(labelIds.get(cardId) ?? []), labelId]);
	}
	return {
		columns,
		cards: cards.map((card) => ({
			...card,
			labelIds: labelIds.get(card.id) ?? [],
		})),
		labels,
	};
}
