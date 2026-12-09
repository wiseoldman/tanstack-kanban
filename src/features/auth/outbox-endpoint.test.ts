// @vitest-environment node
import { describe, expect, it } from "vitest";

import type { OutboxEntry } from "./outbox";
import { outboxResponse } from "./outbox-endpoint";
import { authSettings } from "./settings";

const entries: OutboxEntry[] = [
	{ email: "ada@example.com", url: "http://x/1", sentAt: new Date() },
	{ email: "ada@example.com", url: "http://x/2", sentAt: new Date() },
];
const ask = (query: string) =>
	new Request(`http://localhost/api/dev/outbox${query}`);

describe("outbox endpoint", () => {
	it("answers locally with the newest link for the email", async () => {
		const response = outboxResponse(
			ask("?email=ADA@example.com"),
			authSettings({}),
			entries,
		);

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ url: "http://x/2" });
	});

	it("is not found on a Vercel deploy, even with links in it", async () => {
		const production = authSettings({
			VERCEL: "1",
			VERCEL_ENV: "production",
			BETTER_AUTH_SECRET: "s".repeat(32),
			RESEND_API_KEY: "re_123",
			RESEND_FROM: "login@example.com",
		});

		const response = outboxResponse(
			ask("?email=ada@example.com"),
			production,
			entries,
		);

		expect(response.status).toBe(404);
		expect(await response.text()).not.toContain("http://x");
	});

	it("is not found when Resend sends the links", () => {
		const settings = authSettings({
			RESEND_API_KEY: "re_123",
			RESEND_FROM: "login@example.com",
		});

		expect(
			outboxResponse(ask("?email=ada@example.com"), settings, entries).status,
		).toBe(404);
	});

	it("says when no link was sent to that email, or none was named", () => {
		expect(
			outboxResponse(ask("?email=bob@example.com"), authSettings({}), entries)
				.status,
		).toBe(404);
		expect(outboxResponse(ask(""), authSettings({}), entries).status).toBe(400);
	});
});
