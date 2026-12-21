// The fixed part of `/verify` in one command: pnpm check, serve the
// production build, sign in through the dev outbox, check `/` plus the given
// pages, stop the server, print the report.
//
//   node .claude/skills/verify/verify.ts [page ...] [--not-found <page>]...
//                                        [--email <address>] [--keep-serving]
//
// Exit 0 on PASS, 1 on FAIL, 2 on bad arguments. Screenshots go to .verify/.
// `/sign-in` is checked signed out, in its own browser context.
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

import { type Browser, chromium } from "@playwright/test";

import {
	checkPages,
	formatReport,
	type Step,
	signIn,
	verdict,
} from "./browser-check.ts";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const serverScript = fileURLToPath(new URL("./server.ts", import.meta.url));
const screenshotDir = join(root, ".verify");
const isWindows = process.platform === "win32";

const USAGE =
	"Usage: node .claude/skills/verify/verify.ts [page ...] [--not-found <page>]... [--email <address>] [--keep-serving]";

function parse() {
	try {
		const { values, positionals } = parseArgs({
			allowPositionals: true,
			options: {
				"not-found": { type: "string", multiple: true, default: [] },
				email: { type: "string" },
				"keep-serving": { type: "boolean", default: false },
			},
		});
		const paths = [...positionals, ...values["not-found"]];
		const bad = paths.find((path) => !path.startsWith("/"));
		if (bad) throw new Error(`Pages are paths starting with "/": ${bad}`);
		return {
			// `/` is always checked, first.
			pages: [...new Set(["/", ...positionals])],
			notFound: values["not-found"],
			email: values.email ?? `verify-${randomUUID()}@example.test`,
			keepServing: values["keep-serving"],
		};
	} catch (error) {
		console.error(`${(error as Error).message}\n${USAGE}`);
		process.exit(2);
	}
}

/**
 * `pnpm` is a .cmd shim on Windows, which only a shell can launch. Node wants
 * one command string there (DEP0190), not args: these are plain words.
 */
function pnpm(args: string[]): boolean {
	const result = spawnSync(
		isWindows ? ["pnpm", ...args].join(" ") : "pnpm",
		isWindows ? [] : args,
		{ cwd: root, shell: isWindows, stdio: "inherit" },
	);
	return result.status === 0;
}

/** Runs `server.ts <command>`, echoing its output; returns its stdout. */
function server(command: "start" | "stop"): { ok: boolean; stdout: string } {
	const result = spawnSync(process.execPath, [serverScript, command], {
		cwd: root,
		// The build's output is long: room for it, so it isn't cut off.
		maxBuffer: 64 * 1024 * 1024,
		stdio: ["ignore", "pipe", "inherit"],
		encoding: "utf8",
	});
	process.stdout.write(result.stdout ?? "");
	return { ok: result.status === 0, stdout: result.stdout ?? "" };
}

function skipped(name: string): Step {
	return { name, status: "skipped", detail: "an earlier step failed" };
}

/** `.verify/index.png`, with `/` on every platform. */
function reportPath(path: string | undefined): string | undefined {
	return path && relative(root, path).split(sep).join("/");
}

async function browserCheck(
	url: string,
	options: ReturnType<typeof parse>,
): Promise<Step> {
	const step = "browser check";
	let browser: Browser | undefined;
	try {
		browser = await chromium.launch({
			// Same override as playwright.config.ts.
			executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined,
		});
		const signedIn = await browser.newContext();
		try {
			await signIn(signedIn, url, options.email);
		} catch (error) {
			return {
				name: step,
				status: "fail",
				detail: `sign-in as ${options.email} failed: ${(error as Error).message}`,
			};
		}
		const pages = await checkPages(signedIn, {
			baseUrl: url,
			pages: options.pages.filter((path) => !isSignIn(path)),
			notFound: options.notFound,
			screenshotDir,
		});
		const signInPages = options.pages.filter(isSignIn);
		if (signInPages.length > 0) {
			const signedOut = await browser.newContext();
			pages.push(
				...(await checkPages(signedOut, {
					baseUrl: url,
					pages: signInPages,
					screenshotDir,
				})),
			);
		}
		return {
			name: step,
			status: pages.every((page) => page.status === "pass") ? "pass" : "fail",
			detail: `signed in as ${options.email}`,
			pages: pages.map((page) => ({
				...page,
				screenshot: reportPath(page.screenshot),
			})),
		};
	} catch (error) {
		return {
			name: step,
			status: "fail",
			detail: `the browser failed: ${(error as Error).message.split("\n")[0]} (set PLAYWRIGHT_CHROMIUM_PATH to use another Chromium)`,
		};
	} finally {
		await browser?.close();
	}
}

function isSignIn(path: string): boolean {
	return new URL(path, "http://x").pathname === "/sign-in";
}

async function main(): Promise<void> {
	const options = parse();
	const steps: Step[] = [];

	const checked = pnpm(["check"]);
	steps.push({ name: "pnpm check", status: checked ? "pass" : "fail" });

	let url: string | undefined;
	if (checked) {
		const serve = server("start");
		url = serve.stdout.match(/Serving the production build at (\S+)/)?.[1];
		steps.push(
			serve.ok && url
				? { name: "serve", status: "pass", detail: url }
				: { name: "serve", status: "fail", detail: "see the output above" },
		);
	} else {
		steps.push(skipped("serve"));
	}

	steps.push(url ? await browserCheck(url, options) : skipped("browser check"));

	if (url && options.keepServing) {
		steps.push({
			name: "stop",
			status: "pass",
			detail: `kept serving ${url} (--keep-serving): run \`node .claude/skills/verify/server.ts stop\` when done`,
		});
	} else {
		const stop = server("stop");
		steps.push({ name: "stop", status: stop.ok ? "pass" : "fail" });
	}

	console.log(`\n${formatReport(steps)}`);
	process.exitCode = verdict(steps) === "PASS" ? 0 : 1;
}

await main();
