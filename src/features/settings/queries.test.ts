// @vitest-environment node

import { beforeEach, describe, expect, it } from "vitest";

import { type Db, openMemoryDb } from "#/db";
import { createAuth } from "#/features/auth/auth";
import { account, session, user, verification } from "#/features/auth/schema";
import { addColumn, createBoard } from "#/features/board/queries";
import { board, boardColumn } from "#/features/board/schema";
import { addCard } from "#/features/cards/queries";
import { card } from "#/features/cards/schema";
import { createLabel } from "#/features/labels/queries";
import { cardLabel, label } from "#/features/labels/schema";
import { createTemplate } from "#/features/templates/queries";
import { template } from "#/features/templates/schema";
import { workspace } from "#/features/workspaces/schema";

import {
	deleteUser,
	readSettings,
	renameUser,
	unlinkProvider,
} from "./queries";

async function addUser(db: Db, id: string): Promise<string> {
	await db.insert(user).values({
		id,
		name: id,
		email: `${id}@example.test`,
		emailVerified: true,
	});
	return id;
}

describe("Changing the display name", () => {
	let db: Db;
	let ada: string;
	let grace: string;

	beforeEach(async () => {
		db = await openMemoryDb();
		ada = await addUser(db, "ada");
		grace = await addUser(db, "grace");
	});

	it("saves the trimmed name for that User only", async () => {
		expect(await renameUser(db, ada, "  Ada Lovelace ")).toBe("Ada Lovelace");

		expect((await readSettings(db, ada))?.name).toBe("Ada Lovelace");
		expect((await readSettings(db, grace))?.name).toBe("grace");
	});

	it("refuses a blank name and one over the limit", async () => {
		await expect(renameUser(db, ada, "   ")).rejects.toThrow(
			"Display name is required",
		);
		await expect(renameUser(db, ada, "x".repeat(51))).rejects.toThrow(
			"Display name is at most 50 characters",
		);
		expect((await readSettings(db, ada))?.name).toBe("ada");
	});
});

describe("Linked sign-ins", () => {
	let db: Db;

	beforeEach(async () => {
		db = await openMemoryDb();
		await addUser(db, "ada");
		await addUser(db, "grace");
	});

	async function link(userId: string, providerId: string) {
		await db.insert(account).values({
			id: `${userId}-${providerId}`,
			accountId: `${userId}-at-${providerId}`,
			providerId,
			userId,
		});
	}

	it("lists none for a User who signs in only by magic link", async () => {
		expect((await readSettings(db, "ada"))?.providers).toEqual([]);
	});

	it("lists the User's linked providers, Google before GitHub", async () => {
		await link("ada", "github");
		await link("ada", "google");
		await link("grace", "google");

		expect(await readSettings(db, "ada")).toEqual({
			name: "ada",
			email: "ada@example.test",
			providers: ["google", "github"],
		});
	});

	it("unlinks one provider from that User only, even their last", async () => {
		await link("ada", "github");
		await link("grace", "github");

		expect(await unlinkProvider(db, "ada", "github")).toBe(true);

		expect((await readSettings(db, "ada"))?.providers).toEqual([]);
		expect((await readSettings(db, "grace"))?.providers).toEqual(["github"]);
	});

	it("says so when the provider wasn't linked", async () => {
		expect(await unlinkProvider(db, "ada", "google")).toBe(false);
	});
});

describe("Deleting a User", () => {
	let db: Db;

	beforeEach(async () => {
		db = await openMemoryDb();
	});

	/** Asks Better Auth for a magic link, so the row has the shape it stores. */
	async function requestLink(email: string) {
		const auth = createAuth({
			db,
			secret: "test-secret-0123456789abcdefghijklmnop",
			baseURL: "http://localhost:3000",
			sender: { send: async () => {} },
		});
		await auth.api.signInMagicLink({
			body: { email, callbackURL: "/" },
			headers: new Headers(),
		});
	}

	/**
	 * A User with a Board and a Template, each with a Column, Card and Label,
	 * a session, a GitHub account and an unused magic link.
	 */
	async function addFullUser(id: string) {
		await addUser(db, id);
		await db.insert(session).values({
			id: `${id}-session`,
			token: `${id}-token`,
			userId: id,
			expiresAt: new Date(Date.now() + 60_000),
		});
		await requestLink(`${id}@example.test`);
		await db.insert(account).values({
			id: `${id}-account`,
			accountId: `${id}-github`,
			providerId: "github",
			userId: id,
		});
		const board = await createBoard(db, id, { name: `${id}'s board` });
		const template = await createTemplate(db, id, { name: `${id}'s template` });
		for (const holder of [{ boardId: board.id }, { templateId: template.id }]) {
			const column = await addColumn(db, id, holder, { name: "To do" });
			const made = await createLabel(db, id, holder, {
				name: "Bug",
				color: "red",
			});
			await addCard(db, id, column?.id ?? "", {
				title: "Write it",
				labelIds: [made?.id ?? ""],
			});
		}
	}

	/** Every row in every table the User's data lives in. */
	async function counts() {
		const tables = {
			user,
			session,
			account,
			verification,
			board,
			template,
			workspace,
			boardColumn,
			card,
			label,
			cardLabel,
		};
		const result: Record<string, number> = {};
		for (const [name, table] of Object.entries(tables)) {
			result[name] = (await db.select().from(table)).length;
		}
		return result;
	}

	it("removes every row the User owns and nothing of other Users", async () => {
		await addFullUser("ada");
		await addFullUser("grace");
		// A row of some other kind that names Ada but isn't a magic link stays.
		await db.insert(verification).values({
			id: "other",
			identifier: "something-else",
			value: "ada@example.test, not JSON",
			expiresAt: new Date(Date.now() + 60_000),
		});
		const one = {
			user: 1,
			session: 1,
			account: 1,
			verification: 1,
			board: 1,
			template: 1,
			workspace: 1,
			boardColumn: 2,
			card: 2,
			label: 2,
			cardLabel: 2,
		};
		// Two Users' magic links, and the other row.
		expect(await counts()).toEqual({
			...Object.fromEntries(Object.entries(one).map(([k, v]) => [k, v * 2])),
			verification: 3,
		});

		await deleteUser(db, "ada");

		// Grace's magic link, and the other row.
		expect(await counts()).toEqual({ ...one, verification: 2 });
		expect(await readSettings(db, "ada")).toBeUndefined();
		expect((await readSettings(db, "grace"))?.name).toBe("grace");
	});

	it("removes the User's magic links however the email was typed", async () => {
		await addUser(db, "ada");
		await addUser(db, "grace");
		await requestLink("Ada@Example.test");
		await requestLink("ADA@EXAMPLE.TEST");
		await requestLink("Grace@Example.test");
		// A row of some other kind that holds Ada's email stays.
		await db.insert(verification).values({
			id: "other",
			identifier: "something-else",
			value: JSON.stringify({ type: "other", email: "Ada@Example.test" }),
			expiresAt: new Date(Date.now() + 60_000),
		});

		await deleteUser(db, "ada");

		const left = await db
			.select()
			.from(verification)
			.orderBy(verification.value);
		expect(left.map(({ value }) => JSON.parse(value))).toEqual([
			{ type: "magic-link", email: "Grace@Example.test" },
			{ type: "other", email: "Ada@Example.test" },
		]);
	});
});
