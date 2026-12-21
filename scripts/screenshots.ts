// `pnpm screenshots`: refreshes the README's hero images in docs/images/.
//
// Seeds a fresh, throwaway PGlite database in a temp folder (never the dev,
// e2e or verify one), builds the app, serves it on a free port, signs in as
// the Seed User and captures the "Mobile app launch" demo Board in light and
// dark at a fixed desktop size with animations off. Re-run it after a UI
// change and commit the new images.
//
// Set PLAYWRIGHT_CHROMIUM_PATH to use a preinstalled Chromium instead of the
// one `pnpm exec playwright install chromium` downloads.
import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, statSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { type Browser, chromium, type Page } from "@playwright/test";

import { SEED_USER } from "./seed.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const outDir = join(root, "docs", "images");
const BOARD = "Mobile app launch";
/** Wide enough for all five Columns beside the sidebar, short enough to skip empty space. */
const VIEWPORT = { width: 1840, height: 600 };
const SCHEMES = ["light", "dark"] as const;
const READY_TIMEOUT_MS = 60_000;
const isWindows = process.platform === "win32";

/**
 * `pnpm` is a .cmd shim on Windows, which only a shell can launch. Node wants
 * one command string there (DEP0190), not args: these are plain words.
 */
function pnpmCommand(args: string[]): [string, string[]] {
	return isWindows ? [["pnpm", ...args].join(" "), []] : ["pnpm", args];
}

function pnpm(args: string[], env: NodeJS.ProcessEnv): void {
	const result = spawnSync(...pnpmCommand(args), {
		cwd: root,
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

/**
 * Signs in as the Seed User the way a person does, reading the magic link
 * from the local-only outbox (GET /api/dev/outbox), like e2e/helpers/auth.ts.
 */
async function signInAsSeedUser(page: Page, baseURL: string) {
	await page.goto(`${baseURL}/sign-in`);
	await hydrated(page);
	await page.getByLabel("Email").fill(SEED_USER.email);
	await page.getByRole("button", { name: "Email me a sign-in link" }).click();
	await page.getByRole("heading", { name: "Check your email" }).waitFor();
	const response = await page.request.get(
		`${baseURL}/api/dev/outbox?email=${encodeURIComponent(SEED_USER.email)}`,
	);
	if (!response.ok()) {
		throw new Error(`No sign-in link in the outbox: ${await response.text()}`);
	}
	const { url } = (await response.json()) as { url: string };
	await page.goto(url);
	await page.waitForURL(`${baseURL}/`);
	await hydrated(page);
}

async function capture(browser: Browser, baseURL: string) {
	mkdirSync(outDir, { recursive: true });
	for (const colorScheme of SCHEMES) {
		// A fresh context per scheme: the Theme stays on System, so the
		// emulated scheme picks light or dark.
		const context = await browser.newContext({
			viewport: VIEWPORT,
			deviceScaleFactor: 2, // sharp on high-density screens, still well under 400 KB
			colorScheme,
			reducedMotion: "reduce",
		});
		const page = await context.newPage();
		await signInAsSeedUser(page, baseURL);
		await page.getByRole("link", { name: new RegExp(`^${BOARD}\\b`) }).click();
		await page.getByRole("heading", { name: BOARD, level: 1 }).waitFor();
		await hydrated(page);
		// No hover highlight from the click, and fonts loaded, before the capture.
		await page.mouse.move(0, VIEWPORT.height - 1);
		await page.evaluate(() => document.fonts.ready);
		const path = join(outDir, `board-${colorScheme}.png`);
		await page.screenshot({ path, animations: "disabled", caret: "hide" });
		const kb = Math.round(statSync(path).size / 1024);
		console.log(`Saved ${path} (${kb} KB)`);
		await context.close();
	}
}

async function main() {
	// A throwaway database: PGlite in a temp folder, deleted afterwards. The
	// shell's DATABASE_URL and PGLITE_DIR are dropped so nothing else is opened.
	const dbDir = mkdtempSync(join(tmpdir(), "kanban-screenshots-"));
	const { DATABASE_URL: _url, PGLITE_DIR: _dir, ...shellEnv } = process.env;
	const env = { ...shellEnv, PGLITE_DIR: dbDir };
	const port = await freePort();
	const baseURL = `http://localhost:${port}`;
	let server: ChildProcess | undefined;
	let browser: Browser | undefined;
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
				cwd: root,
				env,
				detached: !isWindows,
				shell: isWindows,
				windowsHide: true,
				stdio: "ignore",
			},
		);
		await waitUntilServing(baseURL, server);
		browser = await chromium.launch({
			executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined,
		});
		await capture(browser, baseURL);
	} finally {
		await browser?.close();
		cleanUp();
	}
}

try {
	await main();
} catch (error) {
	console.error((error as Error).message);
	process.exitCode = 1;
}
