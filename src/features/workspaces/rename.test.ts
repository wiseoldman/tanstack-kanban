// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";

import { type Db, openMemoryDb } from "#/db";
import { user } from "#/features/auth/schema";

import { defaultWorkspace, findWorkspace } from "./queries";
import { renameWorkspace } from "./rename";

describe("Renaming a Workspace", () => {
	let db: Db;

	beforeEach(async () => {
		db = await openMemoryDb();
		for (const id of ["ada", "bob"]) {
			await db
				.insert(user)
				.values({ id, name: id, email: `${id}@example.test` });
		}
	});

	it("saves the trimmed name", async () => {
		const { id } = await defaultWorkspace(db, "ada");

		expect(await renameWorkspace(db, "ada", id, "  Analytical Engine ")).toBe(
			true,
		);

		expect((await findWorkspace(db, "ada", id))?.name).toBe(
			"Analytical Engine",
		);
	});

	it("follows the Board name rules", async () => {
		const { id } = await defaultWorkspace(db, "ada");
		const rename = (name: string) => renameWorkspace(db, "ada", id, name);

		await expect(rename("   ")).rejects.toThrow("A Workspace needs a name");
		await expect(rename("x".repeat(41))).rejects.toThrow(
			"A Workspace name is at most 40 characters",
		);
		await expect(rename("a\0b")).rejects.toThrow(
			"A Workspace name can't contain a null character",
		);
		expect((await findWorkspace(db, "ada", id))?.name).toBe("Personal");
		expect(await rename("x".repeat(40))).toBe(true);
	});

	it("leaves another User's Workspace alone, like a missing one", async () => {
		const { id } = await defaultWorkspace(db, "ada");

		expect(await renameWorkspace(db, "bob", id, "Mine now")).toBe(false);
		expect(
			await renameWorkspace(db, "bob", crypto.randomUUID(), "Mine now"),
		).toBe(false);
		expect(await renameWorkspace(db, "bob", "not-an-id", "Mine now")).toBe(
			false,
		);
		expect((await findWorkspace(db, "ada", id))?.name).toBe("Personal");
	});
});
