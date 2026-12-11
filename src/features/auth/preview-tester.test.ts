// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { openMemoryDb } from "#/db";

import { type Auth, createAuth, getSessionUser } from "./auth";
import type { OutboxEntry } from "./outbox";
import { previewTesterResponse } from "./preview-tester";
import { outboxSender } from "./sender";
import { authSettings } from "./settings";

const BASE_URL = "https://kanban-git-pr-1.vercel.app";
const ENDPOINT = `${BASE_URL}/api/preview/tester-sign-in`;
const TESTER = "tester@example.com";

const hosted = {
	VERCEL: "1",
	BETTER_AUTH_SECRET: "s".repeat(32),
	RESEND_API_KEY: "re_123",
	RESEND_FROM: "login@example.com",
};
const preview = authSettings({
	...hosted,
	VERCEL_ENV: "preview",
	PREVIEW_TESTER_EMAIL: TESTER,
});

/** A sign-in page form post, as the browser sends it. */
function post(
	fields: Record<string, string>,
	headers: Record<string, string> = { origin: BASE_URL },
) {
	return new Request(ENDPOINT, {
		method: "POST",
		headers: {
			"content-type": "application/x-www-form-urlencoded",
			...headers,
		},
		body: new URLSearchParams(fields),
	});
}

describe("preview tester sign-in endpoint", () => {
	let sent: OutboxEntry[];
	let auth: Auth;
	const currentAuth = () => Promise.resolve(auth);

	beforeEach(async () => {
		sent = [];
		auth = createAuth({
			db: await openMemoryDb(),
			secret: "test-secret-0123456789abcdefghijklmnop",
			baseURL: BASE_URL,
			// Stands in for Resend: whatever reaches it would be emailed.
			sender: outboxSender(sent),
		});
		vi.spyOn(console, "log").mockImplementation(() => {});
	});

	afterEach(() => {
		vi.restoreAllMocks();
	});

	/** Follows the endpoint's redirect like a browser: where it lands, and as whom. */
	async function follow(response: Response) {
		const link = response.headers.get("location");
		if (!link) throw new Error(`no redirect (status ${response.status})`);
		const verified = await auth.handler(new Request(link));
		const cookie = verified.headers
			.getSetCookie()
			.map((c) => c.split(";")[0])
			.join("; ");
		return {
			location: verified.headers.get("location"),
			user: await getSessionUser(auth, new Headers({ cookie })),
		};
	}

	it("signs in as the tester, creating the User, and follows redirect", async () => {
		const response = await previewTesterResponse(
			post({ redirect: "/boards/abc?x=1" }),
			preview,
			currentAuth,
		);

		expect(response.status).toBe(303);
		const { location, user } = await follow(response);
		expect(location).toBe(`${BASE_URL}/boards/abc?x=1`);
		expect(user).toMatchObject({ email: TESTER, name: "tester" });
	});

	it("reuses the tester User on the next click", async () => {
		const first = await follow(
			await previewTesterResponse(
				post({ redirect: "/" }),
				preview,
				currentAuth,
			),
		);
		const second = await follow(
			await previewTesterResponse(
				post({ redirect: "/" }),
				preview,
				currentAuth,
			),
		);

		expect(second.user?.id).toBe(first.user?.id);
	});

	it("emails nothing: the tester's link goes back to the endpoint, not Resend", async () => {
		await previewTesterResponse(post({ redirect: "/" }), preview, currentAuth);

		expect(sent).toEqual([]);
	});

	it("ignores any email in the request", async () => {
		const response = await previewTesterResponse(
			post({ redirect: "/", email: "victim@example.com" }),
			preview,
			currentAuth,
		);

		const { user } = await follow(response);
		expect(user?.email).toBe(TESTER);
		expect(sent).toEqual([]);
	});

	it("never redirects off the site", async () => {
		const response = await previewTesterResponse(
			post({ redirect: "https://evil.example.com/" }),
			preview,
			currentAuth,
		);

		const { location } = await follow(response);
		expect(location).toBe(`${BASE_URL}/`);
	});

	it("still sends other sign-in links, the tester's included, through the sender", async () => {
		for (const email of ["ada@example.com", TESTER]) {
			await auth.api.signInMagicLink({
				body: { email, callbackURL: "/" },
				headers: new Headers(),
			});
		}

		expect(sent.map((entry) => entry.email)).toEqual([
			"ada@example.com",
			TESTER,
		]);
	});

	it("only accepts POST", async () => {
		const response = await previewTesterResponse(
			new Request(ENDPOINT),
			preview,
			currentAuth,
		);

		expect(response.status).toBe(405);
		expect(response.headers.get("allow")).toBe("POST");
	});

	it("accepts the browser's https Origin when Vercel's function sees http", async () => {
		const behindProxy = new Request(ENDPOINT.replace("https:", "http:"), {
			method: "POST",
			headers: {
				"content-type": "application/x-www-form-urlencoded",
				origin: BASE_URL,
			},
			body: new URLSearchParams({ redirect: "/" }),
		});

		const response = await previewTesterResponse(
			behindProxy,
			preview,
			currentAuth,
		);

		expect(response.status).toBe(303);
	});

	it("refuses a post from another site", async () => {
		const response = await previewTesterResponse(
			post({ redirect: "/" }, { origin: "https://evil.example.com" }),
			preview,
			currentAuth,
		);

		expect(response.status).toBe(403);
		const noOrigin = await previewTesterResponse(
			post({ redirect: "/" }, {}),
			preview,
			currentAuth,
		);
		expect(noOrigin.status).toBe(403);
	});

	it("is not found wherever the tester is off", async () => {
		const elsewhere = [
			authSettings({}),
			authSettings({ PREVIEW_TESTER_EMAIL: TESTER }),
			authSettings({ ...hosted, VERCEL_ENV: "preview" }),
			// Staging: production on Vercel, even with the variable set.
			authSettings({
				...hosted,
				VERCEL_ENV: "production",
				PREVIEW_TESTER_EMAIL: TESTER,
			}),
		];

		for (const settings of elsewhere) {
			const response = await previewTesterResponse(
				post({ redirect: "/" }),
				settings,
				currentAuth,
			);
			expect(response.status).toBe(404);
		}
		expect(sent).toEqual([]);
	});
});
