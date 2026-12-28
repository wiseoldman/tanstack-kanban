import { defineConfig, devices } from "@playwright/test";

import { worktreeEnv } from "./scripts/worktree-env.ts";

// Each worktree serves e2e on its own port, from its own PGlite folder, so
// a `pnpm dev` in the same worktree can keep running: see
// scripts/worktree-env.ts.
const { e2ePort: port, pgliteDirs } = worktreeEnv();
const localURL = `http://localhost:${port}`;

// Set PLAYWRIGHT_BASE_URL to run the specs against a deployed app (e.g. the
// test environment) instead of building and serving one locally.
const deployedURL = process.env.PLAYWRIGHT_BASE_URL || undefined;
const baseURL = deployedURL ?? localURL;

// Vercel deployment protection lets CI through with this secret. The header
// goes on every request, so assets and server functions pass too.
const bypassSecret = process.env.VERCEL_AUTOMATION_BYPASS_SECRET || undefined;

const launchOptions = {
	executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined,
};

export default defineConfig({
	testDir: "./e2e",
	fullyParallel: true,
	forbidOnly: !!process.env.CI,
	// CI retries a failed test to collect its trace, but a test that passes
	// only on a retry still fails the run, so flaky specs can't hide (#239).
	retries: process.env.CI ? 2 : 0,
	failOnFlakyTests: !!process.env.CI,
	reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
	use: {
		baseURL,
		extraHTTPHeaders: bypassSecret
			? { "x-vercel-protection-bypass": bypassSecret }
			: undefined,
		trace: "on-first-retry",
	},
	// Every spec runs at a desktop and a phone viewport, both in Chromium,
	// except tests tagged `@desktop-only`: what they check can't differ on a
	// phone (the server's HTML, errors, refreshes, the keyboard, colours). Leave
	// the tag off anything about layout, touch, dragging or scrolling.
	// Set PLAYWRIGHT_CHROMIUM_PATH where a preinstalled Chromium must be used
	// instead of the one `playwright install` downloads.
	projects: [
		{
			name: "desktop",
			use: { ...devices["Desktop Chrome"], launchOptions },
		},
		{
			name: "phone",
			grepInvert: /@desktop-only/,
			use: { ...devices["Pixel 7"], launchOptions },
		},
	],
	// e2e runs against the production build, not the dev server, on a freshly
	// seeded database. A deployed app is already served, so nothing is
	// started or seeded for it.
	webServer: deployedURL
		? undefined
		: {
				command: `pnpm db:seed && pnpm build && pnpm preview --port ${port} --strictPort`,
				env: { PGLITE_DIR: pgliteDirs.e2e },
				url: localURL,
				reuseExistingServer: !process.env.CI,
				timeout: 120_000,
			},
});
