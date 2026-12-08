// Shared helpers for the Claude Code hooks in this folder.
// Hooks are plain Node scripts so they behave the same on Windows and Linux.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";

/** Reads the JSON event Claude Code writes to the hook's stdin. */
export async function readEvent() {
	let raw = "";
	for await (const chunk of process.stdin) raw += chunk;
	return raw.trim() ? JSON.parse(raw) : {};
}

/** The repo root: Claude Code's project dir, else the event's cwd. */
export function projectDir(event) {
	return process.env.CLAUDE_PROJECT_DIR || event.cwd || process.cwd();
}

/**
 * Runs a package's JS entrypoint with the current Node binary, so no
 * `.cmd` shims or shells are involved. Returns null when the package
 * isn't installed (fresh clone before `pnpm install`).
 */
export function runPackageBin(root, entryInNodeModules, args) {
	const script = path.join(root, "node_modules", entryInNodeModules);
	if (!existsSync(script)) return null;
	return spawnSync(process.execPath, [script, ...args], {
		cwd: root,
		encoding: "utf8",
	});
}
