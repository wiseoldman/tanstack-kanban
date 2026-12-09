import { createServerFn } from "@tanstack/react-start";

import { getDb } from "#/db";
import { requireUser } from "#/features/auth/auth.functions";

import type { LabelColor } from "./label-text";
import {
	addCardLabel,
	createLabel,
	deleteLabel,
	removeCardLabel,
	updateLabel,
} from "./queries";

// Each one runs on the server, signed in only, and touches only Labels and
// Cards on the signed-in User's Boards. A write to something missing or
// someone else's, or a Label from another Board than the Card's, rejects
// with "Not found". The board view reads the Labels with its Board
// (`getBoard` in board/boards.functions.ts).

/** Adds a Label to a Board. */
export const createLabelFn = createServerFn({ method: "POST" })
	.middleware([requireUser])
	.validator((input: { boardId: string; name: string; color: LabelColor }) => ({
		boardId: String(input.boardId),
		name: String(input.name),
		color: String(input.color) as LabelColor,
	}))
	.handler(async ({ context, data }) =>
		found(
			await createLabel(await getDb(), context.user.id, data.boardId, {
				name: data.name,
				color: data.color,
			}),
		),
	);

/** Renames a Label, recolours it or both. */
export const updateLabelFn = createServerFn({ method: "POST" })
	.middleware([requireUser])
	.validator(
		(input: { labelId: string; name?: string; color?: LabelColor }) => ({
			labelId: String(input.labelId),
			name: input.name === undefined ? undefined : String(input.name),
			color:
				input.color === undefined
					? undefined
					: (String(input.color) as LabelColor),
		}),
	)
	.handler(async ({ context, data }) =>
		found(
			await updateLabel(await getDb(), context.user.id, data.labelId, {
				name: data.name,
				color: data.color,
			}),
		),
	);

/** Deletes a Label for good, taking it off every Card. */
export const deleteLabelFn = createServerFn({ method: "POST" })
	.middleware([requireUser])
	.validator((input: { labelId: string }) => ({
		labelId: String(input.labelId),
	}))
	.handler(async ({ context, data }) => {
		found(await deleteLabel(await getDb(), context.user.id, data.labelId));
	});

/** Puts one of its Board's Labels on a Card. */
export const addCardLabelFn = createServerFn({ method: "POST" })
	.middleware([requireUser])
	.validator((input: { cardId: string; labelId: string }) => ({
		cardId: String(input.cardId),
		labelId: String(input.labelId),
	}))
	.handler(async ({ context, data }) => {
		found(
			await addCardLabel(
				await getDb(),
				context.user.id,
				data.cardId,
				data.labelId,
			),
		);
	});

/** Takes a Label off a Card. */
export const removeCardLabelFn = createServerFn({ method: "POST" })
	.middleware([requireUser])
	.validator((input: { cardId: string; labelId: string }) => ({
		cardId: String(input.cardId),
		labelId: String(input.labelId),
	}))
	.handler(async ({ context, data }) => {
		found(
			await removeCardLabel(
				await getDb(),
				context.user.id,
				data.cardId,
				data.labelId,
			),
		);
	});

function found<T>(result: T | undefined | false): T {
	if (result === undefined || result === false) throw new Error("Not found");
	return result;
}
