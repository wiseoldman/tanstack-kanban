// Starts the Playwright MCP server that `/verify` drives the app with.
// .mcp.json runs this through `node`, so it works on Windows too, where
// `pnpm` is a .cmd shim that only a shell can launch.
//
// stdout is the MCP protocol stream: pnpm runs silent so nothing else lands
// on it.
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const PLAYWRIGHT_MCP = "@playwright/mcp@0.0.86";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const isWindows = process.platform === "win32";

const args = [
	"--silent",
	"dlx",
	PLAYWRIGHT_MCP,
	"--headless",
	// In-memory profile: sessions in parallel worktrees share no browser state.
	"--isolated",
	// Relative to cwd (the repo root): a Windows shell would split an absolute
	// path that contains a space.
	"--output-dir",
	".verify",
];
// Same override as playwright.config.ts, for machines that must use a
// preinstalled Chromium.
if (process.env.PLAYWRIGHT_CHROMIUM_PATH) {
	args.push("--executable-path", quoteForShell(process.env.PLAYWRIGHT_CHROMIUM_PATH));
}

/**
 * On Windows the args pass through cmd.exe, which splits on spaces and reads
 * `&`, `^` and the like. Quoted, a path is taken whole (paths can't hold `"`).
 */
function quoteForShell(arg: string): string {
	return isWindows ? `"${arg}"` : arg;
}

// Through a shell Node wants one command string (DEP0190); args are quoted
// above where they need it.
const child = spawn(isWindows ? ["pnpm", ...args].join(" ") : "pnpm", isWindows ? [] : args, {
	cwd: root,
	stdio: "inherit",
	shell: isWindows,
	windowsHide: true,
});
child.on("exit", (code) => process.exit(code ?? 1));
// On Windows `child` is cmd.exe: killing only it would leave pnpm, the MCP
// server and the browser running, so take down the whole tree.
for (const signal of ["SIGINT", "SIGTERM"] as const) {
	process.on(signal, () => {
		if (isWindows && child.pid !== undefined) {
			spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], {
				stdio: "ignore",
			});
		} else {
			child.kill(signal);
		}
	});
}
