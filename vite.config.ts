import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import { devtools } from "@tanstack/devtools-vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig } from "vite";

import { loadWorktreeEnv } from "./scripts/worktree-env.ts";

// Per-worktree ports: see scripts/worktree-env.ts.
const { port, e2ePort } = loadWorktreeEnv(
	fileURLToPath(new URL(".", import.meta.url)),
	process.env,
);

const config = defineConfig({
	resolve: { tsconfigPaths: true },
	server: { port, strictPort: true },
	preview: { port: e2ePort, strictPort: true },
	plugins: [devtools(), tailwindcss(), tanstackStart(), viteReact()],
});

export default config;
