import { expect, type Locator, type Page, test } from "@playwright/test";

import { signIn } from "./helpers/auth";

// Built-in Templates (#116): create a Board from one through New's "Use
// template" switch, or from a Template's read-only preview on /templates.
// Runs at both viewports; each test signs in as its own new User.

const SOFTWARE_COLUMNS = [
	"Backlog",
	"To Do",
	"In Progress",
	"Code Review",
	"Done",
];

/** Clicks `button` until `opened` shows: a click before hydration is lost. */
async function clickUntil(button: Locator, opened: Locator) {
	await expect(async () => {
		await button.click();
		await expect(opened).toBeVisible({ timeout: 1_000 });
	}).toPass();
}

/** The Column names on the page, left to right. */
const columnNames = (page: Page) =>
	page
		.getByRole("list", { name: "Columns" })
		.getByRole("heading", { level: 2 });

/** Checks the open Board has Software Development's Columns and Labels. */
async function expectSoftwareBoard(page: Page, name: string) {
	await expect(page).toHaveURL(/\/boards\/[0-9a-f-]{36}$/);
	await expect(page.getByRole("heading", { level: 1 })).toHaveText(name);
	await expect(columnNames(page)).toHaveText(SOFTWARE_COLUMNS);

	const labels = page.getByRole("dialog", { name: "Labels" });
	await clickUntil(
		page.getByRole("button", { name: "Board actions" }),
		page.getByRole("menu"),
	);
	await page.getByRole("menuitem", { name: "Labels" }).click();
	for (const label of ["Bug", "Feature", "Chore"]) {
		await expect(labels.getByText(label, { exact: true })).toBeVisible();
	}
}

test("New with Use template creates a Board with the Template's Columns and Labels", async ({
	page,
}) => {
	await signIn(page);
	const dialog = page.getByRole("dialog", { name: "New board" });
	await clickUntil(page.getByRole("button", { name: "New" }), dialog);

	const useTemplate = dialog.getByRole("switch", { name: "Use template" });
	await expect(useTemplate).not.toBeChecked();
	await useTemplate.click();
	await expect(dialog.getByRole("radio", { name: /Basic/ })).toBeChecked();
	await dialog.getByRole("radio", { name: /Software Development/ }).check();
	await dialog.getByLabel("Name").fill("Kanban app");
	await dialog.getByRole("button", { name: "Create" }).click();
	await expect(dialog).toBeHidden();

	await page
		.getByRole("main")
		.getByRole("link", { name: "Kanban app" })
		.click();
	await expectSoftwareBoard(page, "Kanban app");
});

test("New without Use template still creates a blank Board", async ({
	page,
}) => {
	await signIn(page);
	const dialog = page.getByRole("dialog", { name: "New board" });
	await clickUntil(page.getByRole("button", { name: "New" }), dialog);
	await dialog.getByLabel("Name").fill("Blank");
	await dialog.getByRole("button", { name: "Create" }).click();

	await page.getByRole("main").getByRole("link", { name: "Blank" }).click();
	await expect(page.getByText("No columns yet.")).toBeVisible();
});

test("Templates lists the built-ins, and a preview's Use template creates a Board", async ({
	page,
}) => {
	await signIn(page, { path: "/templates" });
	const list = page.getByRole("list", { name: "Built-in templates" });
	await expect(list.getByRole("link")).toHaveText([
		/Basic\s*3 columns · no labels/,
		/Software Development\s*5 columns · 3 labels/,
	]);

	await list.getByRole("link", { name: /Software Development/ }).click();
	await expect(page).toHaveURL("/templates/builtin/software-development");
	await expect(page).toHaveTitle(
		"Software Development · Templates · TanStack Kanban",
	);
	await expect(columnNames(page)).toHaveText(SOFTWARE_COLUMNS);

	const dialog = page.getByRole("dialog", {
		name: "New board from Software Development",
	});
	await clickUntil(page.getByRole("button", { name: "Use template" }), dialog);
	await dialog.getByLabel("Board name").fill("Sprint 1");
	await dialog.getByRole("button", { name: "Create board" }).click();

	await expectSoftwareBoard(page, "Sprint 1");
});

test("a built-in Template's preview offers no editing", async ({ page }) => {
	await signIn(page, { path: "/templates/builtin/basic" });

	await expect(page.getByRole("heading", { level: 1 })).toHaveText("Basic");
	await expect(columnNames(page)).toHaveText(["To do", "In progress", "Done"]);
	// Nothing on the board itself is a control: no rename, drag or delete.
	await expect(
		page.getByRole("list", { name: "Columns" }).getByRole("button"),
	).toHaveCount(0);
	await expect(page.getByRole("main").getByRole("textbox")).toHaveCount(0);
	for (const name of [
		"Add column",
		"Board actions",
		"Delete template",
		"Labels",
		"Add card",
	]) {
		await expect(page.getByRole("button", { name, exact: true })).toHaveCount(
			0,
		);
	}
	await expect(
		page.getByRole("button", { name: "Use template" }),
	).toBeVisible();
});

test("an unknown built-in Template is not found", async ({ page }) => {
	await signIn(page, { path: "/templates/builtin/nope" });
	await expect(
		page.getByRole("heading", { name: "Template not found" }),
	).toBeVisible();
});
