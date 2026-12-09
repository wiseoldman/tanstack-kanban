// @vitest-environment node
import { describe, expect, it } from "vitest";

import { authSettings } from "./settings";

const vercel = { VERCEL: "1", VERCEL_ENV: "production" };

describe("authSettings", () => {
	it("locally uses the outbox and a fixed dev secret", () => {
		const settings = authSettings({});

		expect(settings.sender).toEqual({ kind: "outbox" });
		expect(settings.outboxReadable).toBe(true);
		expect(settings.secret.length).toBeGreaterThanOrEqual(32);
	});

	it("uses Resend when its key and sender are set", () => {
		const settings = authSettings({
			RESEND_API_KEY: "re_123",
			RESEND_FROM: "Kanban <login@example.com>",
		});

		expect(settings.sender).toEqual({
			kind: "resend",
			apiKey: "re_123",
			from: "Kanban <login@example.com>",
		});
		expect(settings.outboxReadable).toBe(false);
	});

	it("refuses half a Resend config instead of falling back to the outbox", () => {
		expect(() => authSettings({ RESEND_API_KEY: "re_123" })).toThrow(
			"Set both RESEND_API_KEY and RESEND_FROM",
		);
	});

	it("never exposes the outbox on a Vercel deploy", () => {
		for (const VERCEL_ENV of ["production", "preview", undefined]) {
			const settings = authSettings({
				VERCEL: "1",
				VERCEL_ENV,
				BETTER_AUTH_SECRET: "s".repeat(32),
				RESEND_API_KEY: "re_123",
				RESEND_FROM: "login@example.com",
			});
			expect(settings.outboxReadable).toBe(false);
		}
	});

	it("keeps the outbox for Nitro's Vercel dev runner", () => {
		expect(
			authSettings({ VERCEL: "1", VERCEL_ENV: "development" }).outboxReadable,
		).toBe(true);
	});

	it("refuses a Vercel deploy without its secret or Resend", () => {
		expect(() =>
			authSettings({
				...vercel,
				RESEND_API_KEY: "re_123",
				RESEND_FROM: "login@example.com",
			}),
		).toThrow("BETTER_AUTH_SECRET is not set");
		expect(() =>
			authSettings({ ...vercel, BETTER_AUTH_SECRET: "s".repeat(32) }),
		).toThrow("RESEND_API_KEY and RESEND_FROM");
	});

	it("uses BETTER_AUTH_URL when set, else trusts this deploy's own hosts", () => {
		expect(
			authSettings({ BETTER_AUTH_URL: "https://kanban.example.com" }).baseURL,
		).toBe("https://kanban.example.com");

		expect(
			authSettings({
				...vercel,
				BETTER_AUTH_SECRET: "s".repeat(32),
				RESEND_API_KEY: "re_123",
				RESEND_FROM: "login@example.com",
				VERCEL_URL: "kanban-abc123.vercel.app",
				VERCEL_BRANCH_URL: "kanban-git-main.vercel.app",
				VERCEL_PROJECT_PRODUCTION_URL: "kanban.vercel.app",
			}).baseURL,
		).toEqual({
			allowedHosts: [
				"kanban-abc123.vercel.app",
				"kanban-git-main.vercel.app",
				"kanban.vercel.app",
			],
			protocol: "https",
		});

		expect(authSettings({}).baseURL).toEqual({
			allowedHosts: ["localhost:*", "127.0.0.1:*"],
			protocol: "http",
		});
	});
});
