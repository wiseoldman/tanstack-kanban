// The fixed part of `/verify` in one command: pnpm check, serve the
// production build, sign in through the dev outbox, check `/` plus the given
// pages, stop the server, print the report.
//
//   node .claude/skills/verify/verify.ts [page ...] [--not-found <page>]...
//                                        [--email <address>] [--keep-serving]
//
// Exit 0 on PASS, 1 on FAIL, 2 on bad arguments. Screenshots go to .verify/.
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

import { chromium } from "@playwright/test";

import {
	checkPages,
	formatReport,
	type PageResult,
	type Step,
	signIn,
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

/** Runs a command with its output on this terminal; true when it exits 0. */
function run(command: string, args: string[]): { ok: boolean; stdout: string } {
	const result = spawnSync(
		// `pnpm` is a .cmd shim on Windows, which only a shell can launch.
		isWindows && command === "pnpm" ? ["pnpm", ...args].join(" ") : command,
		isWindows && command === "pnpm" ? [] : args,
		{
			cwd: root,
			shell: isWindows && command === "pnpm",
			stdio: ["ignore", "pipe", "inherit"],
			encoding: "utf8",
		},
	);
	process.stdout.write(result.stdout ?? "");
	return { ok: result.status === 0, stdout: result.stdout ?? "" };
}

function skipped(name: string): Step {
	return { name, status: "skipped", detail: "an earlier step failed" };
}

async function browserCheck(
	url: string,
	options: ReturnType<typeof parse>,
): Promise<Step> {
	const browser = await chromium.launch({
		// Same override as playwright.config.ts.
		executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined,
	});
	try {
		const context = await browser.newContext();
		try {
			await signIn(context, url, options.email);
		} catch (error) {
			return {
				name: "browser check",
				status: "fail",
				detail: `sign-in as ${options.email} failed: ${(error as Error).message}`,
			};
		}
		const pages: PageResult[] = (
			await checkPages(context, {
				baseUrl: url,
				pages: options.pages,
				notFound: options.notFound,
				screenshotDir,
			})
		).map((page) => ({
			...page,
			screenshot: page.screenshot && relative(root, page.screenshot),
		}));
		return {
			name: "browser check",
			status: pages.every((page) => page.status === "pass") ? "pass" : "fail",
			detail: `signed in as ${options.email}`,
			pages,
		};
	} catch (error) {
		return {
			name: "browser check",
			status: "fail",
			detail: `the browser failed: ${(error as Error).message.split("\n")[0]} (set PLAYWRIGHT_CHROMIUM_PATH to use another Chromium)`,
		};
	} finally {
		await browser.close();
	}
}

async function main(): Promise<void> {
	const options = parse();
	const steps: Step[] = [];

	const check = run("pnpm", ["check"]);
	steps.push({ name: "pnpm check", status: check.ok ? "pass" : "fail" });

	let url: string | undefined;
	if (check.ok) {
		const serve = run(process.execPath, [serverScript, "start"]);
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
		const stop = run(process.execPath, [serverScript, "stop"]);
		steps.push({ name: "stop", status: stop.ok ? "pass" : "fail" });
	}

	const report = formatReport(steps);
	console.log(`\n${report}`);
	process.exitCode = report.startsWith("/verify: PASS") ? 0 : 1;
}

await main();
