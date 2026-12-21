// Before and after screenshots for a PR's Evidence section (the `pr` skill).
// Not `pnpm screenshots`, which refreshes the README's images.
//
//   node scripts/pr-screenshots.ts --label before --issue 242 \
//     /settings "board-menu=/ > link:Mobile app launch > button:Board actions"
//
// Saves `.pr-<issue>/<label>-<desktop|phone>-<name>.png` for every page given:
// desktop at 1280x720 (the e2e desktop size, at 2x for sharpness), phone as a
// Pixel 7 (the e2e phone project). A
// page is `[name=]/path`, then optional `> role:Name` clicks, each on the
// first element with that ARIA role whose accessible name starts with Name:
// that is how to reach a Board (ids are random) or open a menu or dialog.
//
// Without --url it seeds a throwaway PGlite database in a temp folder, builds
// the app and serves it on a free port, as `pnpm screenshots` does. With
// --url <origin> it uses an app already running there, such as main's build
// served from another worktree for the "before" shots. It signs in as the
// Seed User, who owns the demo Boards, or as a new User with --new-user.
//
// Set PLAYWRIGHT_CHROMIUM_PATH to use a preinstalled Chromium.
import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, statSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import {
	type Browser,
	type BrowserContextOptions,
	chromium,
	devices,
	type Page,
} from "@playwright/test";

import { SEED_USER } from "./seed.ts";

/** The repo root. A function, so the unit tests can import this file under jsdom. */
const repoRoot = () => fileURLToPath(new URL("..", import.meta.url));
const READY_TIMEOUT_MS = 60_000;
const isWindows = process.platform === "win32";

const USAGE = `Usage: node scripts/pr-screenshots.ts --label <before|after|…> --issue <n> [--url <origin>] [--new-user] [--full-page] <page>...
  <page>  [name=]/path [> role:Name]...   e.g. "board-menu=/ > link:Mobile app launch > button:Board actions"`;

/** Roles a click step may name: the ones a person clicks to reach a state. */
const CLICKABLE_ROLES = [
	"button",
	"checkbox",
	"combobox",
	"gridcell",
	"link",
	"menuitem",
	"menuitemcheckbox",
	"menuitemradio",
	"option",
	"radio",
	"row",
	"switch",
	"tab",
	"treeitem",
] as const;

type ClickableRole = (typeof CLICKABLE_ROLES)[number];

export interface Click {
	role: ClickableRole;
	/** The start of the element's accessible name. */
	name: string;
}

export interface Shot {
	/** File-name part: letters, digits and hyphens. */
	name: string;
	path: string;
	clicks: Click[];
}

export interface Options {
	label: string;
	issue: number;
	shots: Shot[];
	/** Origin of an app already running; undefined builds and serves one. */
	url: string | undefined;
	newUser: boolean;
	fullPage: boolean;
}

const VIEWPORTS = {
	desktop: { ...devices["Desktop Chrome"], deviceScaleFactor: 2 },
	phone: devices["Pixel 7"],
} satisfies Record<string, BrowserContextOptions>;

export type Viewport = keyof typeof VIEWPORTS;

/** A bad command line: the message is printed with the usage. */
export class UsageError extends Error {}

const NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;

function nameFromPath(path: string): string {
	const name = path
		.replace(/[?#].*$/, "")
		.split("/")
		.filter(Boolean)
		.join("-")
		.toLowerCase()
		.replace(/[^a-z0-9-]+/g, "-")
		.replace(/^-+|-+$/g, "");
	return name || "index";
}

function isClickableRole(role: string): role is ClickableRole {
	return (CLICKABLE_ROLES as readonly string[]).includes(role);
}

/** Parses one page argument: `[name=]/path [> role:Name]...`. */
export function parseShot(input: string): Shot {
	const [target = "", ...steps] = input.split(">").map((part) => part.trim());
	if (!target)
		throw new UsageError(`A page is empty: ${JSON.stringify(input)}`);
	const equals = target.indexOf("=");
	const path = equals === -1 ? target : target.slice(equals + 1).trim();
	const name =
		equals === -1 ? nameFromPath(path) : target.slice(0, equals).trim();
	if (!path.startsWith("/")) {
		throw new UsageError(
			`A page's path must start with /: ${JSON.stringify(input)}`,
		);
	}
	if (!NAME.test(name)) {
		throw new UsageError(
			`A page's name takes lowercase letters, digits and hyphens only: ${JSON.stringify(name)}`,
		);
	}
	const clicks = steps.map((step): Click => {
		const colon = step.indexOf(":");
		const role = step.slice(0, colon).trim();
		const accessibleName = step.slice(colon + 1).trim();
		if (colon === -1 || !role || !accessibleName) {
			throw new UsageError(
				`A click is role:name, such as button:Board actions: ${JSON.stringify(step)}`,
			);
		}
		if (!isClickableRole(role)) {
			throw new UsageError(
				`${JSON.stringify(role)} is not a clickable role (${CLICKABLE_ROLES.join(", ")})`,
			);
		}
		return { role, name: accessibleName };
	});
	return { name, path, clicks };
}

/** Parses the command line (without node and the script path). */
export function parseArgs(args: string[]): Options {
	let label: string | undefined;
	let issue: number | undefined;
	let url: string | undefined;
	let newUser = false;
	let fullPage = false;
	const shots: Shot[] = [];
	for (let i = 0; i < args.length; i++) {
		const arg = args[i] ?? "";
		const value = () => {
			const next = args[++i];
			if (next === undefined) throw new UsageError(`${arg} needs a value`);
			return next;
		};
		if (arg === "--label") label = value();
		else if (arg === "--issue") {
			const raw = value();
			issue = /^\d+$/.test(raw) ? Number(raw) : Number.NaN;
		} else if (arg === "--url") url = value();
		else if (arg === "--new-user") newUser = true;
		else if (arg === "--full-page") fullPage = true;
		else if (arg.startsWith("--"))
			throw new UsageError(`Unknown option ${arg}`);
		else shots.push(parseShot(arg));
	}
	if (!label || !NAME.test(label)) {
		throw new UsageError(
			"--label is required: lowercase letters, digits and hyphens, such as before or after",
		);
	}
	if (issue === undefined || !Number.isInteger(issue) || issue < 1) {
		throw new UsageError(
			"--issue is required: the ticket's number, such as 242",
		);
	}
	if (url !== undefined) {
		let parsed: URL;
		try {
			parsed = new URL(url);
		} catch {
			throw new UsageError(`--url is not a URL: ${url}`);
		}
		if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
			throw new UsageError(`--url must be http or https: ${url}`);
		}
		url = parsed.origin;
	}
	if (shots.length === 0) throw new UsageError("Give at least one page");
	const seen = new Set<string>();
	for (const shot of shots) {
		if (seen.has(shot.name)) {
			throw new UsageError(
				`Two pages are named ${shot.name}: give one its own name with name=/path`,
			);
		}
		seen.add(shot.name);
	}
	return { label, issue, shots, url, newUser, fullPage };
}

export function shotFileName(
	label: string,
	viewport: Viewport,
	name: string,
): string {
	return `${label}-${viewport}-${name}.png`;
}

/**
 * `pnpm` is a .cmd shim on Windows, which only a shell can launch. Node wants
 * one command string there (DEP0190), not args: these are plain words.
 */
function pnpmCommand(args: string[]): [string, string[]] {
	return isWindows ? [["pnpm", ...args].join(" "), []] : ["pnpm", args];
}

function pnpm(args: string[], env: NodeJS.ProcessEnv): void {
	const result = spawnSync(...pnpmCommand(args), {
		cwd: repoRoot(),
		env,
		stdio: "inherit",
		shell: isWindows,
	});
	if (result.status !== 0) {
		throw new Error(`pnpm ${args.join(" ")} failed (exit ${result.status})`);
	}
}

/** A port nothing listens on right now. */
function freePort(): Promise<number> {
	return new Promise((resolve, reject) => {
		const server = createServer();
		server.once("error", reject);
		server.listen(0, () => {
			const address = server.address();
			server.close(() =>
				typeof address === "object" && address
					? resolve(address.port)
					: reject(new Error("Could not find a free port")),
			);
		});
	});
}

/** Kills the server and everything it started (pnpm -> vite -> server). */
function killTree(child: ChildProcess): void {
	if (child.pid === undefined || child.exitCode !== null) return;
	if (isWindows) {
		spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], {
			stdio: "ignore",
		});
		return;
	}
	try {
		process.kill(-child.pid, "SIGTERM"); // the detached child leads its own group
	} catch {
		child.kill("SIGTERM");
	}
}

async function waitUntilServing(url: string, server: ChildProcess) {
	const deadline = Date.now() + READY_TIMEOUT_MS;
	while (Date.now() < deadline) {
		if (server.exitCode !== null) break;
		try {
			const response = await fetch(url, { signal: AbortSignal.timeout(2_000) });
			if (response.status < 500) return;
			throw new Error(`The server answered ${response.status} at ${url}`);
		} catch (error) {
			if (
				error instanceof Error &&
				error.message.startsWith("The server answered")
			) {
				throw error;
			}
			await new Promise((resolve) => setTimeout(resolve, 500));
		}
	}
	throw new Error(`The server did not come up at ${url}`);
}

/** Waits for React to mark <html> hydrated (src/routes/__root.tsx). */
async function hydrated(page: Page) {
	await page.locator("html[data-hydrated]").waitFor({ state: "attached" });
}

/** Signs in the way a person does, with the magic link from the local outbox. */
async function signIn(page: Page, baseURL: string, email: string) {
	await page.goto(`${baseURL}/sign-in`);
	await hydrated(page);
	await page.getByLabel("Email").fill(email);
	await page.getByRole("button", { name: "Email me a sign-in link" }).click();
	await page.getByRole("heading", { name: "Check your email" }).waitFor();
	const response = await page.request.get(
		`${baseURL}/api/dev/outbox?email=${encodeURIComponent(email)}`,
	);
	if (!response.ok()) {
		throw new Error(
			`No sign-in link in the outbox (${response.status()}); --url must be a local build, not a deployed app`,
		);
	}
	const { url } = (await response.json()) as { url: string };
	await page.goto(url);
	await page.waitForURL(`${baseURL}/`);
	await hydrated(page);
}

function escapeRegExp(text: string): string {
	return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function capture(browser: Browser, baseURL: string, options: Options) {
	const outDir = join(repoRoot(), `.pr-${options.issue}`);
	mkdirSync(outDir, { recursive: true });
	const email = options.newUser
		? `pr-screenshots-${randomUUID()}@example.test`
		: SEED_USER.email;
	for (const [viewport, device] of Object.entries(VIEWPORTS) as [
		Viewport,
		BrowserContextOptions,
	][]) {
		const context = await browser.newContext({
			...device,
			reducedMotion: "reduce",
		});
		const page = await context.newPage();
		await signIn(page, baseURL, email);
		for (const shot of options.shots) {
			await page.goto(`${baseURL}${shot.path}`);
			await hydrated(page);
			for (const click of shot.clicks) {
				const name = new RegExp(`^${escapeRegExp(click.name)}`);
				await page.getByRole(click.role, { name }).first().click();
				await page.waitForLoadState("networkidle");
			}
			// No hover highlight from a click, and fonts loaded, before the capture.
			if (shot.clicks.length === 0) await page.mouse.move(0, 0);
			await page.evaluate(() => document.fonts.ready);
			const path = join(
				outDir,
				shotFileName(options.label, viewport, shot.name),
			);
			await page.screenshot({
				path,
				fullPage: options.fullPage,
				animations: "disabled",
				caret: "hide",
			});
			const kb = Math.round(statSync(path).size / 1024);
			console.log(`Saved ${path} (${kb} KB)`);
		}
		await context.close();
	}
}

/** Seeds a throwaway database, builds and serves the app, and runs `use`. */
async function withLocalBuild(use: (baseURL: string) => Promise<void>) {
	// The shell's DATABASE_URL and PGLITE_DIR are dropped so nothing else is opened.
	const dbDir = mkdtempSync(join(tmpdir(), "kanban-pr-screenshots-"));
	const { DATABASE_URL: _url, PGLITE_DIR: _dir, ...shellEnv } = process.env;
	const env = { ...shellEnv, PGLITE_DIR: dbDir };
	const port = await freePort();
	const baseURL = `http://localhost:${port}`;
	let server: ChildProcess | undefined;
	const cleanUp = () => {
		if (server) killTree(server);
		try {
			// PGlite may still hold files for a moment after the server stops.
			rmSync(dbDir, { recursive: true, force: true, maxRetries: 5 });
		} catch (error) {
			console.warn(`Could not remove ${dbDir}: ${(error as Error).message}`);
		}
	};
	// The server runs in its own process group, so Ctrl-C needs this to stop it.
	for (const signal of ["SIGINT", "SIGTERM"] as const) {
		process.once(signal, () => {
			cleanUp();
			process.exit(1);
		});
	}
	try {
		pnpm(["db:seed"], env);
		pnpm(["build"], env);
		server = spawn(
			...pnpmCommand(["preview", "--port", String(port), "--strictPort"]),
			{
				cwd: repoRoot(),
				env,
				detached: !isWindows,
				shell: isWindows,
				windowsHide: true,
				stdio: "ignore",
			},
		);
		await waitUntilServing(baseURL, server);
		await use(baseURL);
	} finally {
		cleanUp();
	}
}

async function main(args: string[]) {
	const options = parseArgs(args);
	const run = async (baseURL: string) => {
		const browser = await chromium.launch({
			executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined,
		});
		try {
			await capture(browser, baseURL, options);
		} finally {
			await browser.close();
		}
	};
	if (options.url) await run(options.url);
	else await withLocalBuild(run);
}

if (
	process.argv[1] &&
	import.meta.url === pathToFileURL(process.argv[1]).href
) {
	try {
		await main(process.argv.slice(2));
	} catch (error) {
		console.error((error as Error).message);
		if (error instanceof UsageError) console.error(USAGE);
		process.exitCode = 1;
	}
}
