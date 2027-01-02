import { createServerFn } from "@tanstack/react-start";

import { getDb } from "#/db";
import { requireUser } from "#/features/auth/auth.functions";
import { readView } from "#/features/board/view";

import {
	copyTemplate,
	createBoardFromTemplate,
	createTemplate,
	deleteTemplate,
	findTemplate,
	listTemplates,
	makeTemplate,
	renameTemplate,
} from "./queries";

// Each one runs on the server, signed in only, and touches only the
// signed-in User's own Templates and Boards. A write to something missing or
// someone else's rejects with "Not found", the same for both. A Template's
// Columns, Cards and Labels change through the same server functions as a
// Board's.

/**
 * The User's own Templates in one Workspace, newest first, for `/templates`
 * and the New dialog.
 */
export const getTemplates = createServerFn({ method: "GET" })
	.middleware([requireUser])
	.validator((input: { workspaceId: string }) => ({
		workspaceId: String(input.workspaceId),
	}))
	.handler(async ({ context, data }) =>
		listTemplates(await getDb(), context.user.id, data),
	);

/**
 * One of the User's own Templates with what the board view shows of it (see
 * `readView`), or null when it is missing or someone else's. `workspaceId`
 * is the Workspace it is in.
 */
export const getTemplate = createServerFn({ method: "GET" })
	.middleware([requireUser])
	.validator((input: { templateId: string }) => ({
		templateId: String(input.templateId),
	}))
	.handler(async ({ context, data }) => {
		const db = await getDb();
		const template = await findTemplate(db, context.user.id, data.templateId);
		if (!template) return null;
		return {
			template,
			workspaceId: template.workspaceId,
			...(await readView(db, context.user.id, { templateId: template.id })),
		};
	});

/** Creates an empty Template for the User from New on the Templates page. */
export const createTemplateFn = createServerFn({ method: "POST" })
	.middleware([requireUser])
	.validator((input: { name: string; workspaceId: string }) => ({
		name: String(input.name),
		workspaceId: String(input.workspaceId),
	}))
	.handler(async ({ context, data }) =>
		createTemplate(await getDb(), context.user.id, data),
	);

/** Renames the Template; the name follows the New dialog's rules. */
export const renameTemplateFn = createServerFn({ method: "POST" })
	.middleware([requireUser])
	.validator((input: { templateId: string; name: string }) => ({
		templateId: String(input.templateId),
		name: String(input.name),
	}))
	.handler(async ({ context, data }) =>
		found(
			await renameTemplate(await getDb(), context.user.id, data.templateId, {
				name: data.name,
			}),
		),
	);

/**
 * Deletes the Template and its contents for good. Boards made from it stay
 * as they are.
 */
export const deleteTemplateFn = createServerFn({ method: "POST" })
	.middleware([requireUser])
	.validator((input: { templateId: string }) => ({
		templateId: String(input.templateId),
	}))
	.handler(async ({ context, data }) => {
		found(
			await deleteTemplate(await getDb(), context.user.id, data.templateId),
		);
	});

/** Make template: a new Template with a copy of the Board's contents. */
export const makeTemplateFn = createServerFn({ method: "POST" })
	.middleware([requireUser])
	.validator((input: { boardId: string; name: string }) => ({
		boardId: String(input.boardId),
		name: String(input.name),
	}))
	.handler(async ({ context, data }) =>
		found(
			await makeTemplate(await getDb(), context.user.id, data.boardId, {
				name: data.name,
			}),
		),
	);

/**
 * Copy to workspace: a copy of the User's own Template in another of their
 * Workspaces.
 */
export const copyTemplateFn = createServerFn({ method: "POST" })
	.middleware([requireUser])
	.validator((input: { templateId: string; workspaceId: string }) => ({
		templateId: String(input.templateId),
		workspaceId: String(input.workspaceId),
	}))
	.handler(async ({ context, data }) =>
		found(
			await copyTemplate(await getDb(), context.user.id, data.templateId, data),
		),
	);

/**
 * Creates a Board for the User with a copy of a Template, built in or their
 * own, from the New dialog or a Template's page. Rejects with "Not found"
 * when there is no such Template, or it is someone else's.
 */
export const createBoardFromTemplateFn = createServerFn({ method: "POST" })
	.middleware([requireUser])
	.validator(
		(input: { name: string; templateId: string; workspaceId: string }) => ({
			name: String(input.name),
			templateId: String(input.templateId),
			workspaceId: String(input.workspaceId),
		}),
	)
	.handler(async ({ context, data }) =>
		found(await createBoardFromTemplate(await getDb(), context.user.id, data)),
	);

function found<T>(result: T | undefined | false): T {
	if (result === undefined || result === false) throw new Error("Not found");
	return result;
}
