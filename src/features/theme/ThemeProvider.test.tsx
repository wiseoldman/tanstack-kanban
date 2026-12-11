import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ThemedHtml, ThemeProvider } from "./ThemeProvider";

describe("ThemedHtml", () => {
	it.each([
		["dark", '<html lang="en" class="dark">'],
		["light", '<html lang="en" class="light">'],
		["system", '<html lang="en">'],
	] as const)(
		"renders a %s page's <html> as %s on the server",
		(theme, html) => {
			const markup = renderToString(
				<ThemeProvider initial={theme}>
					<ThemedHtml>
						<body />
					</ThemedHtml>
				</ThemeProvider>,
			);
			expect(markup.startsWith(html)).toBe(true);
		},
	);
});
