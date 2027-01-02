// @vitest-environment node
import { sql } from "drizzle-orm";
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	onTestFinished,
	vi,
} from "vitest";

import { type Db, openMemoryDb } from "#/db";
import { workspace } from "#/features/workspaces/schema";

import { type Auth, createAuth, getSessionUser } from "./auth";
import { latestLinkFor, type OutboxEntry } from "./outbox";
import { verification } from "./schema";
import { outboxSender } from "./sender";

const BASE_URL = "http://localhost:3000";

describe("auth (magic link)", () => {
	let db: Db;
	let sent: OutboxEntry[];
	let auth: Auth;

	beforeEach(async () => {
		db = await openMemoryDb();
		sent = [];
		auth = createAuth({
			db,
			secret: "test-secret-0123456789abcdefghijklmnop",
			baseURL: BASE_URL,
			sender: outboxSender(sent),
			rateLimit: false,
		});
		vi.spyOn(console, "log").mockImplementation(() => {});
	});

	afterEach(() => {
		vi.useRealTimers();
		vi.restoreAllMocks();
	});

	async function requestLink(email: string, callbackURL = "/", name?: string) {
		await auth.api.signInMagicLink({
			body: {
				email,
				name,
				callbackURL,
				errorCallbackURL: "/sign-in",
			},
			headers: new Headers(),
		});
		const entry = latestLinkFor(email, sent);
		if (!entry) throw new Error(`no link sent to ${email}`);
		return entry.url;
	}

	/** Opens a link like a browser: returns where it redirects and the cookie. */
	async function openLink(url: string) {
		const response = await auth.handler(new Request(url));
		const cookie = response.headers
			.getSetCookie()
			.map((c) => c.split(";")[0])
			.join("; ");
		return { location: response.headers.get("location"), cookie };
	}

	const userFor = (cookie: string) =>
		getSessionUser(auth, new Headers({ cookie }));

	it("signs in from the link and creates a User named after the email", async () => {
		const url = await requestLink("Ada.Lovelace@example.com", "/settings");

		const { location, cookie } = await openLink(url);

		expect(location).toBe(`${BASE_URL}/settings`);
		expect(await userFor(cookie)).toEqual({
			id: expect.any(String),
			email: "ada.lovelace@example.com",
			name: "ada.lovelace",
		});
	});

	it("gives a new User a Personal Workspace, and no second one later", async () => {
		const first = await openLink(await requestLink("ada@example.com"));
		await openLink(await requestLink("ada@example.com"));

		expect(await db.select().from(workspace)).toMatchObject([
			{ name: "Personal", ownerId: (await userFor(first.cookie))?.id },
		]);
	});

	it("signs the User in even when their Workspace can't be made", async () => {
		vi.spyOn(console, "error").mockImplementation(() => {});
		// The database is reused, so the constraint is dropped again.
		await db.execute(
			sql`ALTER TABLE "workspace" ADD CONSTRAINT "refuse_all" CHECK (false)`,
		);
		onTestFinished(async () => {
			await db.execute(
				sql`ALTER TABLE "workspace" DROP CONSTRAINT "refuse_all"`,
			);
		});

		const { cookie } = await openLink(await requestLink("ada@example.com"));

		expect(await userFor(cookie)).toMatchObject({ email: "ada@example.com" });
		expect(console.error).toHaveBeenCalled();
	});

	it("reuses the User on a later sign-in", async () => {
		const first = await openLink(await requestLink("grace@example.com"));
		const second = await openLink(await requestLink("grace@example.com"));

		const firstUser = await userFor(first.cookie);
		const secondUser = await userFor(second.cookie);

		expect(secondUser?.id).toBe(firstUser?.id);
		expect(second.cookie).not.toBe(first.cookie);
	});

	it("refuses a link that was already used", async () => {
		const url = await requestLink("alan@example.com");
		await openLink(url);

		const again = await openLink(url);

		expect(again.location).toBe(`${BASE_URL}/sign-in?error=INVALID_TOKEN`);
		expect(again.cookie).toBe("");
	});

	it("keeps the link's token out of the database", async () => {
		const url = await requestLink("katherine@example.com");
		const token = new URL(url).searchParams.get("token");

		const stored = await db.select().from(verification);

		expect(token).toMatch(/^\w{32}$/);
		expect(stored).toHaveLength(1);
		expect(JSON.stringify(stored)).not.toContain(token);
		expect((await openLink(url)).cookie).toContain("session_token");
	});

	it("refuses a link after 15 minutes", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		const url = await requestLink("edsger@example.com");

		vi.advanceTimersByTime(15 * 60 * 1000 + 1000);
		const late = await openLink(url);

		expect(late.location).toBe(`${BASE_URL}/sign-in?error=INVALID_TOKEN`);
		expect(late.cookie).toBe("");
	});

	it("has no User without a session, or after signing out", async () => {
		expect(await getSessionUser(auth, new Headers())).toBeNull();

		const { cookie } = await openLink(await requestLink("barbara@example.com"));
		await auth.api.signOut({ headers: new Headers({ cookie }) });

		expect(await userFor(cookie)).toBeNull();
	});

	it.each([
		["trimmed", "  Ada Lovelace ", "Ada Lovelace"],
		["cut to 50 characters", "a".repeat(60), "a".repeat(50)],
		["trimmed again after the cut", `${"a".repeat(49)} bcd`, "a".repeat(49)],
		[
			"cut before an emoji that doesn't fit",
			`${"a".repeat(49)}😀`,
			"a".repeat(49),
		],
		["taken from the email when blank", "   ", "ada"],
	])(
		"creates a User with the link request's name %s",
		async (_, name, saved) => {
			const url = await requestLink("ada@example.com", "/", name);

			const { cookie } = await openLink(url);

			expect((await userFor(cookie))?.name).toBe(saved);
		},
	);

	it("cuts a display name taken from a long email", async () => {
		const url = await requestLink(`${"a".repeat(60)}@example.com`);

		const { cookie } = await openLink(url);

		expect((await userFor(cookie))?.name).toBe("a".repeat(50));
	});

	/** Posts to Better Auth's update endpoint, as a browser with `cookie` would. */
	const updateUser = (cookie: string, body: Record<string, unknown>) =>
		auth.handler(
			new Request(`${BASE_URL}/api/auth/update-user`, {
				method: "POST",
				headers: {
					"content-type": "application/json",
					origin: BASE_URL,
					cookie,
				},
				body: JSON.stringify(body),
			}),
		);

	it("saves a display name set through the update endpoint, trimmed", async () => {
		const { cookie } = await openLink(await requestLink("ada@example.com"));

		const response = await updateUser(cookie, { name: "  Ada Lovelace " });

		expect(response.status).toBe(200);
		expect((await userFor(cookie))?.name).toBe("Ada Lovelace");
	});

	it.each([
		["blank", "   "],
		["too long", "a".repeat(51)],
		["not text", 42],
		["null", null],
	])(
		"refuses a display name that is %s on the update endpoint",
		async (_, name) => {
			const { cookie } = await openLink(await requestLink("ada@example.com"));

			const response = await updateUser(cookie, { name });

			expect(response.status).toBe(400);
			expect((await userFor(cookie))?.name).toBe("ada");
		},
	);

	const imageFor = async (cookie: string) =>
		(await auth.api.getSession({ headers: new Headers({ cookie }) }))?.user
			.image;

	it("saves an https:// profile image, and clears it with null", async () => {
		const { cookie } = await openLink(await requestLink("ada@example.com"));
		const image = "https://example.com/ada.png";

		expect((await updateUser(cookie, { image })).status).toBe(200);
		expect(await imageFor(cookie)).toBe(image);

		expect((await updateUser(cookie, { image: null })).status).toBe(200);
		expect(await imageFor(cookie)).toBeNull();
	});

	it.each([
		["http://example.com/ada.png"],
		["javascript:alert(1)"],
		["data:image/png;base64,AAAA"],
		["https://"],
		["ada.png"],
		[""],
		[42],
	])("refuses %j as a profile image on the update endpoint", async (image) => {
		const { cookie } = await openLink(await requestLink("ada@example.com"));

		const response = await updateUser(cookie, { image });

		expect(response.status).toBe(400);
		expect(await imageFor(cookie)).toBeNull();
	});
});
