// Stop hook: runs the type checker and sends errors back to Claude, so a
// turn can't end with broken types.
import { projectDir, readEvent, runPackageBin } from "./lib.mjs";

const event = await readEvent();
const root = projectDir(event);

// Same command as the `typecheck` script in package.json, run without pnpm
// so no `.cmd` shim is needed on Windows. Keep the two in step.
const result = runPackageBin(root, "typescript/bin/tsc", ["--noEmit"]);
if (result === null) {
	console.log(
		JSON.stringify({
			systemMessage: "Type check skipped: run pnpm install first.",
		}),
	);
	process.exit(0);
}
if (result.status === 0) process.exit(0);

const errors = `${result.stdout}${result.stderr}`.trim();

if (event.stop_hook_active) {
	// Claude already had one go at fixing this after a block. Let the turn
	// end rather than loop, but tell the person types are still broken.
	console.log(
		JSON.stringify({
			systemMessage: `Type check still fails (tsc --noEmit):\n${errors}`,
		}),
	);
	process.exit(0);
}

console.log(
	JSON.stringify({
		decision: "block",
		reason: `tsc --noEmit (pnpm typecheck) fails. Fix these errors before finishing:\n${errors}`,
	}),
);
