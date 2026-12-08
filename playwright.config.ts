import { fileURLToPath } from "node:url";
import { defineConfig, devices } from "@playwright/test";

import { loadWorktreeEnv } from "./scripts/worktree-env.ts";

// Each worktree serves e2e on its own port: see scripts/worktree-env.ts.
const { e2ePort: port } = loadWorktreeEnv(
	fileURLToPath(new URL(".", import.meta.url)),
	process.env,
);
const baseURL = `http://localhost:${port}`;

export default defineConfig({
	testDir: "./e2e",
	fullyParallel: true,
	forbidOnly: !!process.env.CI,
	retries: process.env.CI ? 2 : 0,
	reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
	use: {
		baseURL,
		trace: "on-first-retry",
	},
	projects: [
		{
			name: "chromium",
			use: {
				...devices["Desktop Chrome"],
				// Set PLAYWRIGHT_CHROMIUM_PATH where a preinstalled Chromium must be
				// used instead of the one `playwright install` downloads.
				launchOptions: {
					executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined,
				},
			},
		},
	],
	// e2e runs against the production build, not the dev server.
	webServer: {
		command: `pnpm build && pnpm preview --port ${port} --strictPort`,
		url: baseURL,
		reuseExistingServer: !process.env.CI,
		timeout: 120_000,
	},
});
