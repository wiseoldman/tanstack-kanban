import viteReact from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// Kept apart from vite.config.ts so unit tests don't load the TanStack Start
// server plugin. Playwright specs live in e2e/ and are run by `pnpm test:e2e`.
export default defineConfig({
	resolve: { tsconfigPaths: true },
	plugins: [viteReact()],
	test: {
		environment: "jsdom",
		include: ["src/**/*.test.{ts,tsx}", "scripts/**/*.test.ts"],
		setupFiles: ["./vitest.setup.ts"],
	},
});
