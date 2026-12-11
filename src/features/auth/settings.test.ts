// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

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

	describe("providers", () => {
		const google = {
			GOOGLE_CLIENT_ID: "google-id",
			GOOGLE_CLIENT_SECRET: "google-secret",
		};
		const github = {
			GITHUB_CLIENT_ID: "github-id",
			GITHUB_CLIENT_SECRET: "github-secret",
		};
		const hosted = {
			VERCEL: "1",
			BETTER_AUTH_SECRET: "s".repeat(32),
			RESEND_API_KEY: "re_123",
			RESEND_FROM: "login@example.com",
		};

		it("has none when no provider variables are set", () => {
			expect(authSettings({}).providers).toEqual({});
		});

		it("enables each provider whose client id and secret are set", () => {
			expect(authSettings(google).providers).toEqual({
				google: { clientId: "google-id", clientSecret: "google-secret" },
			});
			expect(authSettings({ ...google, ...github }).providers).toEqual({
				google: { clientId: "google-id", clientSecret: "google-secret" },
				github: { clientId: "github-id", clientSecret: "github-secret" },
			});
		});

		it("leaves a provider with half its config off and logs why, keeping the rest", () => {
			const logged = vi.spyOn(console, "error").mockImplementation(() => {});

			const settings = authSettings({
				...google,
				GITHUB_CLIENT_ID: "github-id",
			});

			expect(settings.providers).toEqual({
				google: { clientId: "google-id", clientSecret: "google-secret" },
			});
			expect(settings.sender).toEqual({ kind: "outbox" });
			expect(logged).toHaveBeenCalledWith(
				"github sign-in is off: set both GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET, or neither",
			);
			logged.mockRestore();
		});

		it("keeps providers on staging and production deploys", () => {
			expect(
				Object.keys(
					authSettings({ ...hosted, VERCEL_ENV: "production", ...google })
						.providers,
				),
			).toEqual(["google"]);
		});

		it("leaves previews magic-link only, since their URLs can't be registered", () => {
			expect(
				authSettings({
					...hosted,
					VERCEL_ENV: "preview",
					...google,
					...github,
				}).providers,
			).toEqual({});
			// Not even half a pair stops a preview: it never offers providers.
			expect(
				authSettings({
					...hosted,
					VERCEL_ENV: "preview",
					GITHUB_CLIENT_ID: "github-id",
				}).providers,
			).toEqual({});
		});
	});

	describe("preview tester", () => {
		const hosted = {
			VERCEL: "1",
			BETTER_AUTH_SECRET: "s".repeat(32),
			RESEND_API_KEY: "re_123",
			RESEND_FROM: "login@example.com",
		};
		const tester = { PREVIEW_TESTER_EMAIL: "tester@example.com" };

		it("is on for a preview deploy with PREVIEW_TESTER_EMAIL set", () => {
			expect(
				authSettings({ ...hosted, VERCEL_ENV: "preview", ...tester })
					.previewTesterEmail,
			).toBe("tester@example.com");
		});

		it("is off on staging and production, even with the variable set", () => {
			expect(
				authSettings({ ...hosted, VERCEL_ENV: "production", ...tester })
					.previewTesterEmail,
			).toBeNull();
		});

		it("is off locally and in e2e, which have no VERCEL_ENV", () => {
			expect(authSettings(tester).previewTesterEmail).toBeNull();
			expect(authSettings({}).previewTesterEmail).toBeNull();
		});

		it("is off on a preview without the variable", () => {
			expect(
				authSettings({ ...hosted, VERCEL_ENV: "preview" }).previewTesterEmail,
			).toBeNull();
			expect(
				authSettings({
					...hosted,
					VERCEL_ENV: "preview",
					PREVIEW_TESTER_EMAIL: "  ",
				}).previewTesterEmail,
			).toBeNull();
		});
	});
});
