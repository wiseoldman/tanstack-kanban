import { defineConfig } from "drizzle-kit";

// `pnpm db:generate` writes SQL migrations into drizzle/ from every feature's
// schema.ts. Commit them; `pnpm db:migrate` applies them (scripts/db-migrate.ts).
export default defineConfig({
	dialect: "postgresql",
	schema: "./src/features/*/schema.ts",
	out: "./drizzle",
});
