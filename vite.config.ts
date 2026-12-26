import tailwindcss from "@tailwindcss/vite";
import { devtools } from "@tanstack/devtools-vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { defineConfig } from "vite";

import { worktreeEnv } from "./scripts/worktree-env.ts";

// Per-worktree ports: see scripts/worktree-env.ts.
const { port, e2ePort } = worktreeEnv();

// Sent with every response. Nitro sets them on what the server answers and
// writes them to Vercel's routing config for the static files its CDN serves
// (which `vite preview` serves without them).
const securityHeaders = {
	"X-Content-Type-Options": "nosniff",
	"Referrer-Policy": "strict-origin-when-cross-origin",
	"Content-Security-Policy": "frame-ancestors 'none'",
	"Content-Security-Policy-Report-Only":
		"script-src 'self'; object-src 'none'; base-uri 'self'",
};

const config = defineConfig({
	resolve: { tsconfigPaths: true },
	// The commit being built, served as <meta name="build-sha"> (see
	// src/routes/__root.tsx). CI builds set GITHUB_SHA (a PR's merge commit
	// on previews); local builds say dev.
	define: { __BUILD_SHA__: JSON.stringify(process.env.GITHUB_SHA ?? "dev") },
	server: { port, strictPort: true },
	preview: { port: e2ePort, strictPort: true },
	plugins: [
		devtools(),
		tailwindcss(),
		tanstackStart(),
		// Builds to Vercel's Build Output API (.vercel/output); `vite preview`
		// still serves it locally for e2e. One build serves every environment,
		// so config is read from process.env at runtime (guarded by
		// src/runtime-config.test.ts).
		nitro({
			preset: "vercel",
			vercel: { functions: { regions: ["fra1"] } },
			routeRules: { "/**": { headers: securityHeaders } },
		}),
		viteReact(),
	],
});

export default config;
