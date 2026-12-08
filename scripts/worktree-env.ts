import { readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";

export interface WorktreeEnv {
	port: number;
	e2ePort: number;
	pgliteDir: string;
}

const DEFAULT_DEV_PORT = 3000;
const DEFAULT_E2E_PORT = 4173;
/** Slots 1..999 keep dev ports (3001-3999) below e2e ports (4174-5172). */
const SLOTS = 999;

/** Ports and database folder for this checkout, read by the Vite and Playwright configs. */
export function worktreeEnv(): WorktreeEnv {
	return loadWorktreeEnv(
		fileURLToPath(new URL("..", import.meta.url)),
		process.env,
	);
}

/**
 * Ports and database folder for the checkout at `root`.
 *
 * Each value comes from the shell, else `.env.local`, else a default. The
 * main checkout defaults to 3000 / 4173; a linked worktree gets a stable
 * offset derived from its path, so worktrees sharing a copied `.env.local`
 * don't clash. Relative paths resolve against `root`.
 */
export function loadWorktreeEnv(
	root: string,
	processEnv: Record<string, string | undefined>,
): WorktreeEnv {
	root = resolve(root);
	const env = {
		...readEnvFile(join(root, ".env.local")),
		...nonEmpty(processEnv),
	};
	const slot = isLinkedWorktree(root) ? 1 + (hash(root) % SLOTS) : 0;
	return {
		port: parsePort("PORT", env.PORT) ?? DEFAULT_DEV_PORT + slot,
		e2ePort: parsePort("E2E_PORT", env.E2E_PORT) ?? DEFAULT_E2E_PORT + slot,
		pgliteDir: resolve(root, env.PGLITE_DIR || ".pglite"),
	};
}

function readEnvFile(path: string): Record<string, string | undefined> {
	try {
		return parseEnv(readFileSync(path, "utf8"));
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") return {};
		throw error;
	}
}

/** Drops unset and empty values, so `PORT=` counts as unset. */
function nonEmpty(
	env: Record<string, string | undefined>,
): Record<string, string> {
	return Object.fromEntries(
		Object.entries(env).filter((entry): entry is [string, string] =>
			Boolean(entry[1]),
		),
	);
}

function parsePort(
	name: string,
	value: string | undefined,
): number | undefined {
	if (!value) return undefined;
	const port = Number(value);
	if (!Number.isInteger(port) || port < 1 || port > 65535) {
		throw new Error(`${name} must be a port number, got "${value}"`);
	}
	return port;
}

/** In a linked worktree `.git` is a file pointing at the main repository. */
function isLinkedWorktree(root: string): boolean {
	try {
		return statSync(join(root, ".git")).isFile();
	} catch {
		return false;
	}
}

/** FNV-1a: small, stable across runs and platforms. */
function hash(text: string): number {
	let h = 0x811c9dc5;
	for (let i = 0; i < text.length; i++) {
		h ^= text.charCodeAt(i);
		h = Math.imul(h, 0x01000193);
	}
	return h >>> 0;
}
