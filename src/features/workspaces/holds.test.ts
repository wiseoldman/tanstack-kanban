// @vitest-environment node
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { type Db, openMemoryDb } from "#/db";
import { user } from "#/features/auth/schema";
import { createBoard } from "#/features/board/queries";
import { board } from "#/features/board/schema";
import {
	createBoardFromTemplate,
	createTemplate,
	makeTemplate,
} from "#/features/templates/queries";

import { defaultWorkspace } from "./queries";
import { workspace } from "./schema";

describe("what a Workspace holds", () => {
	let db: Db;

	beforeEach(async () => {
		db = await openMemoryDb();
		await db
			.insert(user)
			.values({ id: "ada", name: "Ada", email: "ada@example.test" });
	});

	it("puts a blank Board, a Board from a Template and a Template in the User's Workspace", async () => {
		const blank = await createBoard(db, "ada", { name: "Garden" });
		const copy = await createBoardFromTemplate(db, "ada", {
			name: "Home",
			templateId: "basic",
		});
		const template = await createTemplate(db, "ada", { name: "Sprint" });

		const { id } = await defaultWorkspace(db, "ada");
		expect(blank.workspaceId).toBe(id);
		expect(copy?.workspaceId).toBe(id);
		expect(template.workspaceId).toBe(id);
	});

	it("makes a Template in the Board's Workspace", async () => {
		await defaultWorkspace(db, "ada");
		const [other] = await db
			.insert(workspace)
			.values({ name: "Work", ownerId: "ada" })
			.returning();
		const source = await createBoard(db, "ada", { name: "Garden" });
		await db
			.update(board)
			.set({ workspaceId: other?.id })
			.where(eq(board.id, source.id));

		const made = await makeTemplate(db, "ada", source.id, { name: "Sprint" });

		expect(made?.workspaceId).toBe(other?.id);
	});

	it("makes a Template of a Board with no Workspace in the User's oldest one", async () => {
		const [source] = await db
			.insert(board)
			.values({ name: "Garden", ownerId: "ada", key: "GAR" })
			.returning();

		const made = await makeTemplate(db, "ada", source?.id ?? "", {
			name: "Sprint",
		});

		expect(made?.workspaceId).toBe((await defaultWorkspace(db, "ada")).id);
	});

	it("deletes its Boards and Templates with it", async () => {
		const held = await createBoard(db, "ada", { name: "Garden" });
		await createTemplate(db, "ada", { name: "Sprint" });

		await db.delete(workspace).where(eq(workspace.id, held.workspaceId ?? ""));

		expect(await db.select().from(board)).toEqual([]);
		expect(await db.$count(workspace)).toBe(0);
	});
});
