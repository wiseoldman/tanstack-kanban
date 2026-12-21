// Tests for /verify's page checks, against a small local server whose pages
// each break in one way. Run with:
//
//   node --test .claude/skills/verify/browser-check.test.ts
//
// (Vitest's include covers src/ and scripts/ only, and runs in jsdom.)
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";

import { type Browser, chromium } from "@playwright/test";

import { checkPages, formatReport, type PageResult } from "./browser-check.ts";

/** A page the way the app renders one: hydrated, in the shell, with a heading. */
function page(heading: string, script = ""): string {
	return `<!doctype html><html data-hydrated><head><title>t</title></head><body><nav aria-label="Main">Boards</nav><main><h1>${heading}</h1></main><script>${script}</script></body></html>`;
}

const routes: Record<string, { status: number; body: string }> = {
	"/": { status: 200, body: page("Boards") },
	"/console-error": {
		status: 200,
		body: page("Console", "console.error('boom: cannot read id')"),
	},
	"/page-error": {
		status: 200,
		body: page("Throws", "throw new Error('kaboom')"),
	},
	"/bad-status": {
		status: 200,
		body: page("Status", "fetch('/api/broken')"),
	},
	"/failed-request": {
		// Nothing listens on port 9 (discard), so the request itself fails.
		status: 200,
		body: page("Failed", "fetch('http://127.0.0.1:9/x').catch(() => {})"),
	},
	"/blank": {
		status: 200,
		body: "<!doctype html><html data-hydrated><body><div id=root></div></body></html>",
	},
	"/error-boundary": {
		status: 200,
		body: page("Something went wrong!"),
	},
	"/boards/missing": { status: 404, body: page("Board not found") },
	"/raw-404": {
		status: 404,
		body: "<!doctype html><html data-hydrated><body><h1>Not Found</h1></body></html>",
	},
	"/boards/missing-and-broken": {
		status: 404,
		body: page("Board not found", "console.error('also broken')"),
	},
};

let server: Server;
let baseUrl: string;
let browser: Browser;
let screenshotDir: string;

before(async () => {
	server = createServer((request, response) => {
		const path = new URL(request.url ?? "/", "http://x").pathname;
		if (path === "/favicon.ico") {
			response.writeHead(204).end();
			return;
		}
		const route = routes[path];
		if (!route) {
			response.writeHead(500).end("broken");
			return;
		}
		response
			.writeHead(route.status, { "content-type": "text/html" })
			.end(route.body);
	});
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	browser = await chromium.launch({
		executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined,
	});
	screenshotDir = mkdtempSync(join(tmpdir(), "verify-test-"));
});

after(async () => {
	await browser?.close();
	server?.close();
	if (screenshotDir) rmSync(screenshotDir, { recursive: true, force: true });
});

async function check(
	pages: string[],
	notFound: string[] = [],
): Promise<PageResult[]> {
	const context = await browser.newContext();
	try {
		return await checkPages(context, {
			baseUrl,
			pages,
			notFound,
			screenshotDir,
		});
	} finally {
		await context.close();
	}
}

describe("checkPages", () => {
	test("a clean page passes, shows its heading and gets a screenshot", async () => {
		const [result] = await check(["/"]);
		assert.equal(result.status, "pass");
		assert.deepEqual(result.problems, []);
		assert.equal(result.heading, "Deliberately wrong (#248 proof)");
		assert.equal(result.screenshot, join(screenshotDir, "index.png"));
		assert.ok(result.screenshot && existsSync(result.screenshot));
	});

	test("a console error fails the page", async () => {
		const [result] = await check(["/console-error"]);
		assert.equal(result.status, "fail");
		assert.match(
			result.problems.join("\n"),
			/console error: boom: cannot read id/,
		);
	});

	test("an uncaught exception fails the page", async () => {
		const [result] = await check(["/page-error"]);
		assert.equal(result.status, "fail");
		assert.match(result.problems.join("\n"), /kaboom/);
	});

	test("a response of 400 or more fails the page", async () => {
		const [result] = await check(["/bad-status"]);
		assert.equal(result.status, "fail");
		assert.match(result.problems.join("\n"), /500 .*\/api\/broken/);
	});

	test("a request that fails without a response fails the page", async () => {
		const [result] = await check(["/failed-request"]);
		assert.equal(result.status, "fail");
		assert.match(
			result.problems.join("\n"),
			/request failed: .*127\.0\.0\.1:9\/x/,
		);
	});

	test("a page with no content fails as not rendered", async () => {
		const [result] = await check(["/blank"]);
		assert.equal(result.status, "fail");
		assert.match(result.problems.join("\n"), /did not render/);
	});

	test("the router's error boundary fails the page", async () => {
		const [result] = await check(["/error-boundary"]);
		assert.equal(result.status, "fail");
		assert.match(
			result.problems.join("\n"),
			/error boundary: .*Something went wrong!/,
		);
	});

	test("a 404 page that wasn't expected fails", async () => {
		const [result] = await check(["/boards/missing"]);
		assert.equal(result.status, "fail");
		assert.match(result.problems.join("\n"), /404/);
	});

	test("an expected not-found page passes as designed", async () => {
		const [result] = await check([], ["/boards/missing"]);
		assert.equal(result.status, "pass");
		assert.equal(result.notFound, true);
		assert.equal(result.screenshot, join(screenshotDir, "boards-missing.png"));
	});

	test("an expected not-found page outside the app shell fails", async () => {
		const [result] = await check([], ["/raw-404"]);
		assert.equal(result.status, "fail");
		assert.match(result.problems.join("\n"), /not inside the app shell/);
	});

	test("an expected not-found page with another error still fails", async () => {
		const [result] = await check([], ["/boards/missing-and-broken"]);
		assert.equal(result.status, "fail");
		assert.match(result.problems.join("\n"), /also broken/);
	});

	test("an expected not-found page that answers 200 fails", async () => {
		const [result] = await check([], ["/"]);
		assert.equal(result.status, "fail");
		assert.match(result.problems.join("\n"), /expected 404, got 200/);
	});

	test("every page is checked, even after one fails", async () => {
		const results = await check(["/console-error", "/"]);
		assert.deepEqual(
			results.map((r) => [r.path, r.status]),
			[
				["/console-error", "fail"],
				["/", "pass"],
			],
		);
	});
});

describe("formatReport", () => {
	const pass: PageResult = {
		path: "/",
		status: "pass",
		problems: [],
		heading: "Boards",
		screenshot: ".verify/index.png",
		notFound: false,
	};

	test("PASS only when every step passed", () => {
		const text = formatReport([
			{ name: "pnpm check", status: "pass" },
			{ name: "serve", status: "pass", detail: "http://localhost:4391" },
			{ name: "browser check", status: "pass", pages: [pass] },
			{ name: "stop", status: "pass" },
		]);
		assert.equal(
			text,
			[
				"/verify: PASS",
				"1. pnpm check        pass",
				"2. serve             pass  http://localhost:4391",
				"3. browser check     pass",
				'   /                 pass  .verify/index.png  h1 "Boards"',
				"4. stop              pass",
			].join("\n"),
		);
	});

	test("one failed page fails the run and lists its problems", () => {
		const text = formatReport([
			{
				name: "browser check",
				status: "fail",
				pages: [
					pass,
					{
						path: "/boards",
						status: "fail",
						problems: ["console error: TypeError: x", "500 GET http://x/api"],
						screenshot: ".verify/boards.png",
						notFound: false,
					},
				],
			},
		]);
		assert.equal(
			text,
			[
				"/verify: FAIL",
				"1. browser check     fail",
				'   /                 pass  .verify/index.png  h1 "Boards"',
				"   /boards           fail  .verify/boards.png",
				"                     - console error: TypeError: x",
				"                     - 500 GET http://x/api",
			].join("\n"),
		);
	});

	test("a long path keeps two spaces before its status", () => {
		const text = formatReport([
			{
				name: "browser check",
				status: "pass",
				pages: [
					{ ...pass, path: "/boards/does-not-exist", heading: undefined },
				],
			},
		]);
		assert.match(
			text,
			/\n {3}\/boards\/does-not-exist {2}pass {2}\.verify\/index\.png$/,
		);
	});

	test("a not-found page reports as designed", () => {
		const text = formatReport([
			{
				name: "browser check",
				status: "pass",
				pages: [
					{
						...pass,
						path: "/boards/x",
						notFound: true,
						screenshot: ".verify/boards-x.png",
						heading: "Board not found",
					},
				],
			},
		]);
		assert.match(
			text,
			/\/boards\/x {9}pass {2}404 not-found, as designed {2}\.verify\/boards-x\.png/,
		);
	});
});
