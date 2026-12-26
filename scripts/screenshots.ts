// `pnpm screenshots`: refreshes the README's hero images in docs/images/.
//
// Seeds a fresh, throwaway PGlite database in a temp folder (never the dev,
// e2e or verify one), builds the app, serves it on a free port, signs in as
// the Seed User and captures the "Mobile app launch" demo Board in light and
// dark at a fixed 16:9 desktop size with animations off. Re-run it after a UI
// change and commit the new images.
//
// Set PLAYWRIGHT_CHROMIUM_PATH to use a preinstalled Chromium instead of the
// one `pnpm exec playwright install chromium` downloads.
import { mkdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { type Browser, chromium } from "@playwright/test";

import { SEED_USER } from "./seed.ts";
import { hydrated, signIn, withServedBuild } from "./serve-build.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const outDir = join(root, "docs", "images");
const BOARD = "Mobile app launch";
/** 16:9, and wide enough for all five Columns beside the open sidebar: at 1600 the last is cut off. */
const VIEWPORT = { width: 1840, height: 1035 };
const SCHEMES = ["light", "dark"] as const;

async function capture(browser: Browser, baseURL: string) {
	mkdirSync(outDir, { recursive: true });
	for (const colorScheme of SCHEMES) {
		// A fresh context per scheme: the Theme stays on System, so the
		// emulated scheme picks light or dark.
		const context = await browser.newContext({
			viewport: VIEWPORT,
			deviceScaleFactor: 2, // sharp on high-density screens, still well under 400 KB
			colorScheme,
			reducedMotion: "reduce",
		});
		const page = await context.newPage();
		await signIn(page, baseURL, SEED_USER.email);
		await page.getByRole("link", { name: new RegExp(`^${BOARD}\\b`) }).click();
		await page.getByRole("heading", { name: BOARD, level: 1 }).waitFor();
		await hydrated(page);
		// No hover highlight from the click, and fonts loaded, before the capture.
		await page.mouse.move(0, VIEWPORT.height - 1);
		await page.evaluate(() => document.fonts.ready);
		const path = join(outDir, `board-${colorScheme}.png`);
		await page.screenshot({ path, animations: "disabled", caret: "hide" });
		const kb = Math.round(statSync(path).size / 1024);
		console.log(`Saved ${path} (${kb} KB)`);
		await context.close();
	}
}

async function main() {
	await withServedBuild(async (baseURL) => {
		const browser = await chromium.launch({
			executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined,
		});
		try {
			await capture(browser, baseURL);
		} finally {
			await browser.close();
		}
	});
}

try {
	await main();
} catch (error) {
	console.error((error as Error).message);
	process.exitCode = 1;
}
