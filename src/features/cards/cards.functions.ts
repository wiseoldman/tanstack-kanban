import { createServerFn } from "@tanstack/react-start";

import { getDb } from "#/db";
import { requireUser } from "#/features/auth/auth.functions";

import { addCard, deleteCard, moveCard, updateCard } from "./queries";

// Each one runs on the server, signed in only, and touches only Cards on the
// signed-in User's Boards and Templates. A write to something missing or
// someone else's rejects with "Not found", the same for both. The board
// view's loader reads the Cards with the Board or Template (`readView` in
// board/view.ts).

/**
 * Adds a Card at the bottom of a Column, with its description, Labels and
 * due date: all of it is saved, or none of it.
 */
export const addCardFn = createServerFn({ method: "POST" })
	.middleware([requireUser])
	.validator(
		(input: {
			columnId: string;
			title: string;
			description?: string;
			labelIds?: string[];
			dueAt?: Date | null;
		}) => ({
			columnId: String(input.columnId),
			title: String(input.title),
			description:
				input.description === undefined ? undefined : String(input.description),
			labelIds: Array.isArray(input.labelIds)
				? input.labelIds.map(String)
				: undefined,
			dueAt: dueDateInput(input.dueAt),
		}),
	)
	.handler(async ({ context, data }) =>
		found(
			await addCard(await getDb(), context.user.id, data.columnId, {
				title: data.title,
				description: data.description,
				labelIds: data.labelIds,
				dueAt: data.dueAt,
			}),
		),
	);

/** Changes any of a Card's title, description and due date (null clears it). */
export const updateCardFn = createServerFn({ method: "POST" })
	.middleware([requireUser])
	.validator(
		(input: {
			cardId: string;
			title?: string;
			description?: string;
			dueAt?: Date | null;
		}) => ({
			cardId: String(input.cardId),
			title: input.title === undefined ? undefined : String(input.title),
			description:
				input.description === undefined ? undefined : String(input.description),
			dueAt: dueDateInput(input.dueAt),
		}),
	)
	.handler(async ({ context, data }) =>
		found(
			await updateCard(await getDb(), context.user.id, data.cardId, {
				title: data.title,
				description: data.description,
				dueAt: data.dueAt,
			}),
		),
	);

/**
 * Moves a Card to `toIndex` (from 0) among the Cards of `columnId`, its own
 * Column or another on the same Board or Template.
 */
export const moveCardFn = createServerFn({ method: "POST" })
	.middleware([requireUser])
	.validator(
		(input: { cardId: string; columnId: string; toIndex: number }) => ({
			cardId: String(input.cardId),
			columnId: String(input.columnId),
			toIndex: Number(input.toIndex),
		}),
	)
	.handler(async ({ context, data }) =>
		found(
			await moveCard(
				await getDb(),
				context.user.id,
				data.cardId,
				data.columnId,
				data.toIndex,
			),
		),
	);

/** Deletes a Card for good. */
export const deleteCardFn = createServerFn({ method: "POST" })
	.middleware([requireUser])
	.validator((input: { cardId: string }) => ({
		cardId: String(input.cardId),
	}))
	.handler(async ({ context, data }) => {
		found(await deleteCard(await getDb(), context.user.id, data.cardId));
	});

/** Anything but a date becomes an invalid one, which the queries reject. */
function dueDateInput(value: unknown): Date | null | undefined {
	if (value === undefined || value === null) return value;
	return value instanceof Date ? value : new Date(Number.NaN);
}

function found<T>(result: T | undefined | false): T {
	if (result === undefined || result === false) throw new Error("Not found");
	return result;
}
