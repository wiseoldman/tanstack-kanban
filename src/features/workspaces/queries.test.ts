// @vitest-environment node
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { type Db, openMemoryDb } from "#/db";
import { user } from "#/features/auth/schema";

import { defaultWorkspace, findWorkspace } from "./queries";
import { workspace } from "./schema";

async function addUser(db: Db, id: string) {
	await db.insert(user).values({ id, name: id, email: `${id}@example.test` });
}

const workspacesOf = (db: Db, ownerId: string) =>
	db.select().from(workspace).where(eq(workspace.ownerId, ownerId));

describe("Workspaces", () => {
	let db: Db;

	beforeEach(async () => {
		db = await openMemoryDb();
		await addUser(db, "ada");
		await addUser(db, "bob");
	});

	it("gives a User with none a Personal Workspace, once", async () => {
		const first = await defaultWorkspace(db, "ada");
		const second = await defaultWorkspace(db, "ada");

		expect(first).toMatchObject({ name: "Personal", ownerId: "ada" });
		expect(second).toEqual(first);
		expect(await workspacesOf(db, "ada")).toHaveLength(1);
		expect(await workspacesOf(db, "bob")).toEqual([]);
	});

	it("makes only one when two requests need it at once", async () => {
		const [a, b] = await Promise.all([
			defaultWorkspace(db, "ada"),
			defaultWorkspace(db, "ada"),
		]);

		expect(a).toEqual(b);
		expect(await workspacesOf(db, "ada")).toHaveLength(1);
	});

	it("is the User's oldest one, and none is made when they have one", async () => {
		await db.insert(workspace).values([
			{ name: "Newer", ownerId: "ada", createdAt: new Date("2027-01-02") },
			{ name: "Older", ownerId: "ada", createdAt: new Date("2027-01-01") },
		]);

		expect((await defaultWorkspace(db, "ada")).name).toBe("Older");
		expect(await workspacesOf(db, "ada")).toHaveLength(2);
	});

	it("treats another User's Workspace like a missing one", async () => {
		const adas = await defaultWorkspace(db, "ada");

		expect(await findWorkspace(db, "ada", adas.id)).toEqual(adas);
		expect(await findWorkspace(db, "bob", adas.id)).toBeUndefined();
		expect(await findWorkspace(db, "bob", crypto.randomUUID())).toBeUndefined();
		expect(await findWorkspace(db, "bob", "not-an-id")).toBeUndefined();
	});
});
