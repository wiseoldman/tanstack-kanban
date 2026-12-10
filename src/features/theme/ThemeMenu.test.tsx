import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";

import { SidebarProvider } from "#/components/ui/sidebar";
import { UserMenu } from "#/features/auth/UserMenu";
import { ThemedHtml, ThemeProvider } from "./ThemeProvider";
import type { Theme } from "./theme";

// jsdom has no matchMedia, which the sidebar reads to pick desktop or phone.
beforeEach(() => {
	vi.stubGlobal("matchMedia", (query: string) => ({
		matches: false,
		media: query,
		addEventListener: () => {},
		removeEventListener: () => {},
	}));
	onTestFinished(() => {
		vi.unstubAllGlobals();
		// biome-ignore lint/suspicious/noDocumentCookie: jsdom has no Cookie Store API.
		document.cookie = "theme=; path=/; max-age=0";
	});
});

function renderUserMenu(initial: Theme) {
	render(
		<ThemeProvider initial={initial}>
			<SidebarProvider>
				<UserMenu
					user={{ id: "u1", name: "Ada", email: "ada@example.test" }}
					onSignOut={() => {}}
				/>
			</SidebarProvider>
		</ThemeProvider>,
	);
}

async function openUserMenu() {
	await userEvent.click(
		screen.getByRole("button", { name: "User menu for Ada" }),
	);
	return screen.findByRole("group", { name: "Theme" });
}

describe("the User menu's Theme choice", () => {
	it("offers System, Light and Dark beside Sign out, with the current one ticked", async () => {
		renderUserMenu("light");
		await openUserMenu();

		for (const [name, checked] of [
			["System", "false"],
			["Light", "true"],
			["Dark", "false"],
		]) {
			expect(screen.getByRole("menuitemradio", { name })).toHaveAttribute(
				"aria-checked",
				checked,
			);
		}
		expect(screen.getByRole("menuitem", { name: "Sign out" })).toBeVisible();
	});

	it("saves a pick in the theme cookie and ticks it", async () => {
		renderUserMenu("system");
		await openUserMenu();
		await userEvent.click(screen.getByRole("menuitemradio", { name: "Dark" }));

		expect(document.cookie).toContain("theme=dark");
		await openUserMenu();
		expect(screen.getByRole("menuitemradio", { name: "Dark" })).toHaveAttribute(
			"aria-checked",
			"true",
		);
	});
});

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
