import { expect, test } from "@playwright/test";

import { signIn } from "./helpers/auth";
import { goTo } from "./helpers/navigation";

// vite.config.ts sets these on every response. Static files get them from
// Vercel's CDN, which `vite preview` doesn't imitate, so the smoke test
// checks those on a deployed app.

const SECURITY_HEADERS = {
	"x-content-type-options": "nosniff",
	"referrer-policy": "strict-origin-when-cross-origin",
	"content-security-policy": "frame-ancestors 'none'",
};

test("a page carries the security headers", { tag: "@desktop-only" }, async ({
	request,
}) => {
	const response = await request.get("/sign-in");

	expect(response.status()).toBe(200);
	expect(response.headers()).toMatchObject(SECURITY_HEADERS);
});

test("an auth endpoint carries the security headers", {
	tag: "@desktop-only",
}, async ({ request }) => {
	const response = await request.get("/api/auth/get-session");

	expect(response.status()).toBe(200);
	expect(response.headers()).toMatchObject(SECURITY_HEADERS);
});

test("a server function carries the security headers", {
	tag: "@desktop-only",
}, async ({ page }) => {
	await signIn(page);
	const serverFn = page.waitForResponse((response) =>
		response.url().includes("/_serverFn/"),
	);
	await goTo(page, "Templates");

	const response = await serverFn;
	expect(response.status()).toBe(200);
	expect(response.headers()).toMatchObject(SECURITY_HEADERS);
});

test("the script policy only reports", { tag: "@desktop-only" }, async ({
	request,
}) => {
	const headers = (await request.get("/sign-in")).headers();

	expect(headers["content-security-policy-report-only"]).toContain(
		"script-src 'self'",
	);
	expect(headers["content-security-policy"]).not.toContain("script-src");
});
