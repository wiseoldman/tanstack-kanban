// The fixed part of /verify's browser check: sign in through the dev outbox,
// then visit each page and fail it on console errors, uncaught exceptions,
// failed requests, responses of 400 or more, or a page that doesn't render.
// Used by verify.ts; tested in browser-check.test.ts.
import { mkdirSync } from "node:fs";
import { join } from "node:path";

import type { BrowserContext, Page } from "@playwright/test";

export type Status = "pass" | "fail" | "skipped";

export interface PageResult {
	path: string;
	status: "pass" | "fail";
	/** One line per problem; empty when the page passed. */
	problems: string[];
	/** The first h1's text, so the report shows what rendered. */
	heading?: string;
	screenshot?: string;
	/** Checked on purpose as a not-found page (it must answer 404). */
	notFound: boolean;
}

export interface Step {
	name: string;
	status: Status;
	detail?: string;
	pages?: PageResult[];
}

export interface CheckOptions {
	baseUrl: string;
	/** Paths that must render cleanly, such as `/` or `/boards/42`. */
	pages: string[];
	/** Paths checked on purpose as not-found pages: they must answer 404. */
	notFound?: string[];
	screenshotDir: string;
}

const HYDRATION_TIMEOUT_MS = 15_000;
const SETTLE_TIMEOUT_MS = 5_000;

/** `index` for `/`, else the path without its leading `/`, `/` → `-`. */
export function screenshotName(path: string): string {
	const name = path.replace(/^\//, "").replace(/[^\w.-]+/g, "-");
	if (name === "") return "index";
	return name.startsWith("-") ? `index${name}` : name;
}

/**
 * Signs `context` in as `email` the way a person does, reading the magic
 * link from the dev outbox (GET /api/dev/outbox), and checks it lands on `/`.
 * Throws with what went wrong.
 */
export async function signIn(
	context: BrowserContext,
	baseUrl: string,
	email: string,
): Promise<void> {
	const page = await context.newPage();
	try {
		await page.goto(`${baseUrl}/sign-in`);
		await waitForHydration(page);
		await page.getByLabel("Email").fill(email);
		await page.getByRole("button", { name: "Email me a sign-in link" }).click();
		await page
			.getByRole("heading", { name: "Check your email" })
			.waitFor({ timeout: 10_000 })
			.catch(() => {
				throw new Error('the sign-in page never said "Check your email"');
			});
		const outbox = await page.request.get(
			`${baseUrl}/api/dev/outbox?email=${encodeURIComponent(email)}`,
		);
		if (outbox.status() !== 200) {
			throw new Error(
				`the outbox answered ${outbox.status()} for ${email}: no link was sent`,
			);
		}
		const { url } = (await outbox.json()) as { url: string };
		await page.goto(url);
		await waitForHydration(page);
		const landed = new URL(page.url());
		if (landed.pathname !== "/") {
			throw new Error(`the sign-in link landed on ${landed.pathname}, not /`);
		}
	} finally {
		await page.close();
	}
}

/** Checks every page in order, each in a fresh tab, even after one fails. */
export async function checkPages(
	context: BrowserContext,
	{ baseUrl, pages, notFound = [], screenshotDir }: CheckOptions,
): Promise<PageResult[]> {
	mkdirSync(screenshotDir, { recursive: true });
	const results: PageResult[] = [];
	for (const path of pages) {
		results.push(await checkPage(context, baseUrl, path, false, screenshotDir));
	}
	for (const path of notFound) {
		results.push(await checkPage(context, baseUrl, path, true, screenshotDir));
	}
	return results;
}

interface Seen {
	consoleErrors: { text: string; url: string }[];
	pageErrors: string[];
	failedRequests: string[];
	badResponses: { status: number; method: string; url: string }[];
}

async function checkPage(
	context: BrowserContext,
	baseUrl: string,
	path: string,
	notFound: boolean,
	screenshotDir: string,
): Promise<PageResult> {
	const page = await context.newPage();
	const seen: Seen = {
		consoleErrors: [],
		pageErrors: [],
		failedRequests: [],
		badResponses: [],
	};
	page.on("console", (message) => {
		if (message.type() === "error") {
			seen.consoleErrors.push({
				text: message.text(),
				url: message.location().url,
			});
		}
	});
	page.on("pageerror", (error) => seen.pageErrors.push(error.message));
	page.on("requestfailed", (request) => {
		seen.failedRequests.push(
			`request failed: ${request.method()} ${request.url()} (${request.failure()?.errorText ?? "no response"})`,
		);
	});
	page.on("response", (response) => {
		if (response.status() >= 400) {
			seen.badResponses.push({
				status: response.status(),
				method: response.request().method(),
				url: response.url(),
			});
		}
	});

	const url = new URL(path, baseUrl).href;
	const problems: string[] = [];
	let heading: string | undefined;
	let screenshot: string | undefined;
	try {
		const response = await page.goto(url);
		const status = response?.status();
		if (notFound && status !== 404) {
			problems.push(`expected 404, got ${status ?? "no response"}`);
		}
		const hydrated = await waitForHydration(page).then(
			() => true,
			() => false,
		);
		// Let requests the page starts after hydrating finish (or fail).
		await page
			.waitForLoadState("networkidle", { timeout: SETTLE_TIMEOUT_MS })
			.catch(() => {});
		const text = (await page.locator("body").innerText()).trim();
		if (!hydrated || text === "") {
			problems.push(
				hydrated
					? "did not render: the page has no text"
					: "did not render: the app never hydrated",
			);
		}
		heading =
			(
				await page
					.locator("h1")
					.first()
					.textContent({ timeout: 1_000 })
					.catch(() => null)
			)?.trim() || undefined;
		screenshot = join(screenshotDir, `${screenshotName(path)}.png`);
		await page.screenshot({ path: screenshot, fullPage: true });
	} catch (error) {
		problems.push(`could not load: ${(error as Error).message.split("\n")[0]}`);
	} finally {
		await page.close();
	}

	problems.push(...errorsOf(seen, notFound ? url : undefined));
	return {
		path,
		status: problems.length === 0 ? "pass" : "fail",
		problems,
		heading,
		screenshot,
		notFound,
	};
}

/**
 * Every error the page produced. For a not-found page (`notFoundUrl`), its
 * own 404 is expected: one 404 response for the URL and the one console
 * "Failed to load resource … 404" Chrome logs for it are let through once.
 */
function errorsOf(seen: Seen, notFoundUrl?: string): string[] {
	const responses = [...seen.badResponses];
	const consoleErrors = [...seen.consoleErrors];
	if (notFoundUrl) {
		const own = responses.findIndex(
			(r) => r.status === 404 && r.url === notFoundUrl,
		);
		if (own !== -1) responses.splice(own, 1);
		const log = consoleErrors.findIndex(
			(e) =>
				e.url === notFoundUrl &&
				/^Failed to load resource: .*\b404\b/.test(e.text),
		);
		if (log !== -1) consoleErrors.splice(log, 1);
	}
	return [
		...consoleErrors.map((e) => `console error: ${e.text}`),
		...seen.pageErrors.map((message) => `uncaught exception: ${message}`),
		...seen.failedRequests,
		...responses.map((r) => `${r.status} ${r.method} ${r.url}`),
	];
}

async function waitForHydration(page: Page): Promise<void> {
	await page
		.locator("html[data-hydrated]")
		.waitFor({ state: "attached", timeout: HYDRATION_TIMEOUT_MS });
}

const NAME_WIDTH = 18;
const INDENT = " ".repeat(3 + NAME_WIDTH);

/** The per-step report, verdict first. PASS only when every step passed. */
export function formatReport(steps: Step[]): string {
	const verdict = steps.every((step) => step.status === "pass")
		? "PASS"
		: "FAIL";
	const lines = [`/verify: ${verdict}`];
	steps.forEach((step, index) => {
		const label = column(`${index + 1}. ${step.name}`, 3 + NAME_WIDTH);
		lines.push(join2(label + step.status, step.detail));
		for (const page of step.pages ?? []) {
			const quoted = page.heading ? `h1 "${page.heading}"` : undefined;
			const detail =
				page.status === "pass"
					? page.notFound
						? ["404 not-found, as designed", page.screenshot]
						: [page.screenshot, quoted]
					: [page.screenshot];
			lines.push(
				join2(`   ${column(page.path, NAME_WIDTH)}${page.status}`, ...detail),
			);
			for (const problem of page.problems) lines.push(`${INDENT}- ${problem}`);
		}
	});
	return lines.join("\n");
}

/** Pads `text` to `width`, keeping two spaces after text that's longer. */
function column(text: string, width: number): string {
	return text.length + 2 > width ? `${text}  ` : text.padEnd(width);
}

/** Joins the parts that are set with two spaces. */
function join2(...parts: (string | undefined)[]): string {
	return parts.filter((part) => part).join("  ");
}
