// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";

import { type Db, openMemoryDb } from "#/db";
import { user } from "#/features/auth/schema";
import {
	createBoard,
	listBoardsWithCardCounts,
} from "#/features/board/queries";
import { board } from "#/features/board/schema";
import {
	createBoardFromTemplate,
	createTemplate,
	listTemplates,
} from "#/features/templates/queries";

import { createWorkspace, defaultWorkspace, listWorkspaces } from "./queries";

describe("more than one Workspace", () => {
	let db: Db;
	let personal: string;
	let work: string;

	beforeEach(async () => {
		db = await openMemoryDb();
		await db.insert(user).values([
			{ id: "ada", name: "Ada", email: "ada@example.test" },
			{ id: "bob", name: "Bob", email: "bob@example.test" },
		]);
		personal = (await defaultWorkspace(db, "ada")).id;
		work = (await createWorkspace(db, "ada", { name: " Work " })).id;
	});

	const boardNames = async (workspaceId: string, ownerId = "ada") =>
		(await listBoardsWithCardCounts(db, ownerId, { workspaceId })).map(
			(b) => b.name,
		);
	const templateNames = async (workspaceId: string, ownerId = "ada") =>
		(await listTemplates(db, ownerId, { workspaceId })).map((t) => t.name);

	it("lists a User's Workspaces oldest first, with names that may repeat", async () => {
		await createWorkspace(db, "ada", { name: "Work" });

		expect((await listWorkspaces(db, "ada")).map((w) => w.name)).toEqual([
			"Personal",
			"Work",
			"Work",
		]);
		expect((await listWorkspaces(db, "bob")).map((w) => w.name)).toEqual([
			"Personal",
		]);
	});

	it("keeps a first Workspace named Personal the oldest", async () => {
		await createWorkspace(db, "bob", { name: "Club" });

		expect((await defaultWorkspace(db, "bob")).name).toBe("Personal");
	});

	it("refuses a blank or too long name", async () => {
		await expect(createWorkspace(db, "ada", { name: "  " })).rejects.toThrow(
			"A Workspace needs a name",
		);
		await expect(
			createWorkspace(db, "ada", { name: "x".repeat(101) }),
		).rejects.toThrow("A Workspace name is at most");
	});

	it("lists only the Boards and Templates in the Workspace", async () => {
		await createBoard(db, "ada", { name: "Garden", workspaceId: personal });
		await createBoard(db, "ada", { name: "Launch", workspaceId: work });
		await createBoardFromTemplate(db, "ada", {
			name: "Sprint 1",
			templateId: "basic",
			workspaceId: work,
		});
		await createTemplate(db, "ada", { name: "Chores" });
		await createTemplate(db, "ada", { name: "Retro", workspaceId: work });

		expect(await boardNames(personal)).toEqual(["Garden"]);
		expect(await boardNames(work)).toEqual(["Sprint 1", "Launch"]);
		expect(await templateNames(personal)).toEqual(["Chores"]);
		expect(await templateNames(work)).toEqual(["Retro"]);
	});

	it("counts a Board with no Workspace as in the oldest", async () => {
		await db
			.insert(board)
			.values({ name: "Garden", ownerId: "ada", key: "GAR" });

		expect(await boardNames(personal)).toEqual(["Garden"]);
		expect(await boardNames(work)).toEqual([]);
	});

	it("keeps Board keys unique across a User's Workspaces", async () => {
		const first = await createBoard(db, "ada", { name: "Garden" });
		const second = await createBoard(db, "ada", {
			name: "Garden",
			workspaceId: work,
		});

		expect(second.key).not.toBe(first.key);
	});

	it("treats another User's Workspace like a missing one", async () => {
		await createBoard(db, "ada", { name: "Launch", workspaceId: work });

		for (const id of [work, crypto.randomUUID(), "not-an-id"]) {
			expect(await boardNames(id, "bob")).toEqual([]);
			expect(await templateNames(id, "bob")).toEqual([]);
			await expect(
				createBoard(db, "bob", { name: "Mine", workspaceId: id }),
			).rejects.toThrow("Not found");
			await expect(
				createTemplate(db, "bob", { name: "Mine", workspaceId: id }),
			).rejects.toThrow("Not found");
			await expect(
				createBoardFromTemplate(db, "bob", {
					name: "Mine",
					templateId: "basic",
					workspaceId: id,
				}),
			).rejects.toThrow("Not found");
		}
		expect(await listBoardsWithCardCounts(db, "bob")).toEqual([]);
	});
});
