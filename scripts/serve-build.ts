// Serving a throwaway build for the screenshot scripts (`pnpm screenshots`,
// scripts/pr-screenshots.ts), and signing in to it the way a person does.
//
// The build gets a fresh PGlite database in a temp folder, seeded with
// `pnpm db:seed` (never the dev, e2e or verify one), and is served on a free
// port until the callback ends.
import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import type { Page } from "@playwright/test";

const READY_TIMEOUT_MS = 60_000;
const isWindows = process.platform === "win32";

/** The repo root. A function, so unit tests can import importers under jsdom. */
const repoRoot = () => fileURLToPath(new URL("..", import.meta.url));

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
export async function hydrated(page: Page) {
	await page.locator("html[data-hydrated]").waitFor({ state: "attached" });
}

/** Signs in the way a person does, with the magic link from the local outbox. */
export async function signIn(page: Page, baseURL: string, email: string) {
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
			`No sign-in link in the outbox (${response.status()}): the app must be a local build, not a deployed one`,
		);
	}
	const { url } = (await response.json()) as { url: string };
	await page.goto(url);
	await page.waitForURL(`${baseURL}/`);
	await hydrated(page);
}

/** Seeds a throwaway database, builds and serves the app, and runs `use`. */
export async function withServedBuild(use: (baseURL: string) => Promise<void>) {
	// The shell's DATABASE_URL and PGLITE_DIR are dropped so nothing else is opened.
	const dbDir = mkdtempSync(join(tmpdir(), "kanban-screenshots-"));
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
