// PostToolUse hook for Edit/Write: formats and lint-fixes the changed file
// with Biome. Anything Biome can't fix is fed back to Claude (exit 2).
import path from "node:path";
import { projectDir, readEvent, runPackageBin } from "./lib.mjs";

const event = await readEvent();
const filePath = event.tool_input?.file_path;
if (!filePath) process.exit(0);

const root = projectDir(event);
const relative = path.relative(root, path.resolve(root, filePath));
// Only files inside the repo; Biome's own config decides what it ignores.
const outside =
	relative === ".." ||
	relative.startsWith(`..${path.sep}`) ||
	path.isAbsolute(relative);
if (outside) process.exit(0);

const biomeCheck = () =>
	runPackageBin(root, "@biomejs/biome/bin/biome", [
		"check",
		"--write",
		"--no-errors-on-unmatched",
		"--files-ignore-unknown=true",
		relative,
	]);

let result = biomeCheck();
if (result === null) process.exit(0); // deps not installed yet
// Some fixes (e.g. organize imports) only settle after a second pass.
if (result.status !== 0) result = biomeCheck();

if (result.status !== 0) {
	process.stderr.write(
		`Biome formatted ${relative} but found problems it can't fix:\n${result.stdout}${result.stderr}`,
	);
	process.exit(2);
}
