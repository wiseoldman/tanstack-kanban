// Stop hook: runs the type checker and sends errors back to Claude, so a
// turn can't end with broken types.
import { projectDir, readEvent, runPackageBin } from "./lib.mjs";

const event = await readEvent();
const root = projectDir(event);

const result = runPackageBin(root, "typescript/bin/tsc", ["--noEmit"]);
if (result === null || result.status === 0) process.exit(0);

const errors = `${result.stdout}${result.stderr}`.trim();

if (event.stop_hook_active) {
	// Claude already had one go at fixing this after a block. Let the turn
	// end rather than loop, but tell the person types are still broken.
	console.log(
		JSON.stringify({
			systemMessage: `Type check still fails (pnpm typecheck):\n${errors}`,
		}),
	);
	process.exit(0);
}

console.log(
	JSON.stringify({
		decision: "block",
		reason: `pnpm typecheck fails. Fix these errors before finishing:\n${errors}`,
	}),
);
