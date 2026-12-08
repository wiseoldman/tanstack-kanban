import { globSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Reads of `import.meta.env` that are not Vite built-ins. Vite inlines these
 * at build time, which would bake one environment's config into the bundle.
 */
function findEnvReads(source: string): string[] {
	return (
		source.match(
			/import\.meta\.env(?!\.(?:DEV|PROD|SSR|MODE|BASE_URL)\b)(?:\.\w+)?/g,
		) ?? []
	);
}

describe("findEnvReads", () => {
	it("flags an environment-specific value", () => {
		expect(findEnvReads("const url = import.meta.env.DATABASE_URL;")).toEqual([
			"import.meta.env.DATABASE_URL",
		]);
	});

	it("allows Vite's built-ins", () => {
		const source = [
			"if (import.meta.env.DEV) {}",
			"if (import.meta.env.PROD) {}",
			"if (import.meta.env.SSR) {}",
			"const mode = import.meta.env.MODE;",
			"const base = import.meta.env.BASE_URL;",
		].join("\n");
		expect(findEnvReads(source)).toEqual([]);
	});

	it("flags reads that go around a property name", () => {
		const source = [
			"const { DATABASE_URL } = import.meta.env;",
			'const secret = import.meta.env["BETTER_AUTH_SECRET"];',
		].join("\n");
		expect(findEnvReads(source)).toEqual([
			"import.meta.env",
			"import.meta.env",
		]);
	});
});

describe("source under src/", () => {
	it("reads environment config at runtime, never through import.meta.env", () => {
		const srcDir = import.meta.dirname;
		const thisFile = import.meta.filename;
		const violations = globSync("**/*.{ts,tsx,js,jsx,mts,cts}", {
			cwd: srcDir,
		})
			.map((file) => join(srcDir, file))
			.filter((file) => file !== thisFile)
			.flatMap((file) =>
				findEnvReads(readFileSync(file, "utf8")).map(
					(read) => `${relative(srcDir, file)}: ${read}`,
				),
			);
		expect(
			violations,
			"Read environment config from process.env in server code instead",
		).toEqual([]);
	});
});
