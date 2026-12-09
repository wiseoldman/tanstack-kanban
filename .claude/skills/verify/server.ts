// `/verify`'s server: builds the app and serves the production build on this
// worktree's own e2e port, detached, so the browser check can run against it.
//
//   node .claude/skills/verify/server.ts start   # seed, build, serve; prints the URL
//   node .claude/skills/verify/server.ts stop    # stops the server start left running
//
// State lives in .verify/ (gitignored): server.pid, server.log, screenshots.
import { spawn, spawnSync } from "node:child_process";
import {
	closeSync,
	existsSync,
	mkdirSync,
	openSync,
	readFileSync,
	rmSync,
	statSync,
	writeFileSync,
} from "node:fs";
import { uptime } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { worktreeEnv } from "../../../scripts/worktree-env.ts";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const stateDir = join(root, ".verify");
const pidFile = join(stateDir, "server.pid");
const logFile = join(stateDir, "server.log");
const isWindows = process.platform === "win32";
const READY_TIMEOUT_MS = 60_000;

// Its own PGlite folder, so a `pnpm dev` in the same worktree (which holds
// .pglite/ open) doesn't block it. A PGLITE_DIR from the shell still wins.
const env = { ...process.env, PGLITE_DIR: process.env.PGLITE_DIR || ".pglite-verify" };

/**
 * `pnpm` is a .cmd shim on Windows, which only a shell can launch. Node wants
 * one command string there (DEP0190), not args: these are plain words.
 */
function pnpmCommand(args: string[]): [string, string[]] {
	return isWindows ? [["pnpm", ...args].join(" "), []] : ["pnpm", args];
}

function pnpm(args: string[]): void {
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

function isAlive(pid: number): boolean {
	try {
		process.kill(pid, 0);
		return true;
	} catch {
		return false;
	}
}

/** Kills the process and everything it started (pnpm -> vite -> server). */
function killTree(pid: number): void {
	if (!isAlive(pid)) return;
	if (isWindows) {
		spawnSync("taskkill", ["/pid", String(pid), "/T", "/F"], { stdio: "ignore" });
	} else {
		try {
			process.kill(-pid, "SIGTERM"); // the detached child leads its own group
		} catch {
			process.kill(pid, "SIGTERM");
		}
	}
}

function stop(): void {
	if (!existsSync(pidFile)) {
		console.log("No verify server running.");
		return;
	}
	const pid = Number(readFileSync(pidFile, "utf8"));
	// A pid file from before the last boot names a pid the OS may have handed
	// to an unrelated process since: drop it rather than kill that process.
	const bootedAt = Date.now() - uptime() * 1000;
	const stale = statSync(pidFile).mtimeMs < bootedAt;
	rmSync(pidFile);
	if (stale) {
		console.log(`Dropped a pid file from before the last boot (pid ${pid}).`);
		return;
	}
	killTree(pid);
	console.log(`Stopped verify server (pid ${pid}).`);
}

async function responds(url: string): Promise<boolean> {
	try {
		await fetch(url, { signal: AbortSignal.timeout(2_000) });
		return true;
	} catch {
		return false;
	}
}

async function start(): Promise<void> {
	mkdirSync(stateDir, { recursive: true });
	stop(); // a server left over from an earlier run would serve a stale build

	const { e2ePort } = worktreeEnv();
	const url = `http://localhost:${e2ePort}`;
	if (await responds(url)) {
		throw new Error(
			`Port ${e2ePort} is already in use by another process (${url} responds). ` +
				"Stop it (a running `pnpm test:e2e`?) or set E2E_PORT in the shell.",
		);
	}

	// The database e2e gets: `pnpm db:seed` migrates, then seeds, through
	// scripts/prepare-db.ts, so the browser check sees the seeded Boards.
	pnpm(["db:seed"]);
	pnpm(["build"]);

	// vite.config.ts serves preview on e2ePort with strictPort, so a clash
	// fails loudly instead of silently moving to another port.
	const log = openSync(logFile, "w");
	const child = spawn(...pnpmCommand(["preview"]), {
		cwd: root,
		env,
		detached: true,
		shell: isWindows,
		windowsHide: true,
		stdio: ["ignore", log, log],
	});
	closeSync(log);
	if (child.pid === undefined) throw new Error("Could not start `pnpm preview`.");
	writeFileSync(pidFile, String(child.pid));
	let exited = false;
	child.on("exit", () => {
		exited = true;
	});
	child.unref();

	const deadline = Date.now() + READY_TIMEOUT_MS;
	while (Date.now() < deadline) {
		if (exited) break;
		if (await responds(url)) {
			console.log(`Serving the production build at ${url}`);
			console.log(`Log: ${logFile}`);
			return;
		}
		await new Promise((resolve) => setTimeout(resolve, 500));
	}
	stop();
	throw new Error(
		`The server did not come up at ${url}. Last log lines:\n${readFileSync(logFile, "utf8").split("\n").slice(-20).join("\n")}`,
	);
}

const command = process.argv[2];
try {
	if (command === "start") await start();
	else if (command === "stop") stop();
	else {
		console.error("Usage: node .claude/skills/verify/server.ts start|stop");
		process.exitCode = 2;
	}
} catch (error) {
	console.error((error as Error).message);
	process.exitCode = 1;
}
