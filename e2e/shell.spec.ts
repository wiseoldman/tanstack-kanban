import { expect, type Page, test } from "@playwright/test";

import { signIn } from "./helpers/auth";

// The app shell's navigation, at both viewports (playwright.config.ts runs
// every spec in a desktop and a phone project). Read-only.

const pages = [
	{ link: "Templates", path: "/templates", heading: "Templates" },
	{ link: "Settings", path: "/settings", heading: "Settings" },
	{ link: "Boards", path: "/", heading: "TanStack Kanban" },
] as const;

// Every page is behind sign-in now.
test.beforeEach(async ({ page }) => {
	await signIn(page);
});

const nav = (page: Page) => page.getByRole("navigation", { name: "Main" });
const menuButton = (page: Page) =>
	page.getByRole("button", { name: "Open menu" });

test.describe("desktop", () => {
	test.skip(({ isMobile }) => isMobile, "desktop layout only");

	test("the sidebar is always visible and marks the current page", async ({
		page,
	}) => {
		await page.goto("/");
		await expect(menuButton(page)).toBeHidden();
		await expect(
			nav(page).getByRole("link", { name: "Boards" }),
		).toHaveAttribute("aria-current", "page");

		for (const { link, path, heading } of pages) {
			await nav(page).getByRole("link", { name: link }).click();

			await expect(page).toHaveURL(path);
			await expect(
				page.getByRole("heading", { level: 1, name: heading }),
			).toBeVisible();
			await expect(nav(page)).toBeVisible();
			await expect(nav(page).getByRole("link", { name: link })).toHaveAttribute(
				"aria-current",
				"page",
			);
			await expect(nav(page).locator('[aria-current="page"]')).toHaveCount(1);
		}
	});
});

test.describe("phone", () => {
	test.skip(({ isMobile }) => !isMobile, "phone layout only");

	test("the sidebar opens as a sheet from the menu button and closes on navigation", async ({
		page,
	}) => {
		await page.goto("/");
		await expect(nav(page)).toBeHidden();

		// Opened on the first page, the sheet marks Boards.
		await menuButton(page).click();
		await expect(
			nav(page).getByRole("link", { name: "Boards" }),
		).toHaveAttribute("aria-current", "page");
		await page.keyboard.press("Escape");
		await expect(page.getByRole("dialog")).toBeHidden();

		for (const { link, path, heading } of pages) {
			await menuButton(page).click();
			const sheet = page.getByRole("dialog");
			await expect(sheet).toBeVisible();
			await sheet.getByRole("link", { name: link }).click();

			await expect(page).toHaveURL(path);
			await expect(
				page.getByRole("heading", { level: 1, name: heading }),
			).toBeVisible();
			await expect(sheet).toBeHidden();

			// Reopened, the sheet marks the page we are on.
			await menuButton(page).click();
			await expect(nav(page).getByRole("link", { name: link })).toHaveAttribute(
				"aria-current",
				"page",
			);
			await page.keyboard.press("Escape");
			await expect(sheet).toBeHidden();
		}
	});
});
