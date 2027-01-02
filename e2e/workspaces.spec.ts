import { expect, type Page, test } from "@playwright/test";

import { signIn } from "./helpers/auth";
import { clickUntil } from "./helpers/click";
import { addColumn } from "./helpers/columns";
import { waitForHydration } from "./helpers/hydration";
import { goTo } from "./helpers/navigation";

// Creating and switching Workspaces (#361). Runs at both viewports; each test
// signs in as its own new User.

test.beforeEach(async ({ page }) => {
	await signIn(page);
});

const heading = (page: Page, name: string) =>
	page.getByRole("heading", { level: 1, name });
const switcher = (page: Page) =>
	page.locator('[data-slot="current-workspace"]');
const menuButton = (page: Page) =>
	page.getByRole("button", { name: "Open menu" });
const main = (page: Page) => page.getByRole("main");

/** A phone keeps the switcher in the sidebar's sheet. */
const onPhone = (page: Page) => (page.viewportSize()?.width ?? 0) < 768;

/** Opens the switcher's menu. */
async function openSwitcher(page: Page) {
	if (onPhone(page)) await menuButton(page).click();
	await clickUntil(switcher(page), page.getByRole("menu"));
}

/** The switcher shows `name`. On a phone, opens the sheet and closes it. */
async function expectWorkspace(page: Page, name: string) {
	if (onPhone(page)) await menuButton(page).click();
	// Not its text, which says "Workspace" and so contains "Work".
	await expect(switcher(page)).toHaveAttribute("title", name);
	if (onPhone(page)) {
		await page.keyboard.press("Escape");
		await expect(page.getByRole("dialog")).toHaveCount(0);
	}
}

/**
 * Waits for a switch: the dialog or menu is gone, and on a phone the sheet
 * too, which leaves the menu button reachable again.
 */
async function switched(page: Page) {
	// First the button: while the menu is open, the sheet is hidden from roles.
	if (onPhone(page)) await expect(menuButton(page)).toBeVisible();
	await expect(page.getByRole("dialog")).toHaveCount(0);
}

async function createWorkspace(page: Page, name: string) {
	await openSwitcher(page);
	await page.getByRole("menuitem", { name: "Create workspace" }).click();
	const dialog = page.getByRole("dialog", { name: "Create workspace" });
	await dialog.getByLabel("Name").fill(name);
	await dialog.getByRole("button", { name: "Create" }).click();
	await switched(page);
	await expectWorkspace(page, name);
}

async function switchTo(page: Page, name: string) {
	await openSwitcher(page);
	await page.getByRole("menuitem", { name, exact: true }).click();
	await switched(page);
	await expectWorkspace(page, name);
}

/** Creates a Board from `/`, and returns its address. */
async function createBoard(page: Page, name: string): Promise<string> {
	const dialog = page.getByRole("dialog", { name: "New board" });
	await page.getByRole("button", { name: /^New( board)?$/ }).click();
	await dialog.getByLabel("Name").fill(name);
	await dialog.getByRole("button", { name: "Create" }).click();
	await expect(dialog).toBeHidden();
	const link = main(page).getByRole("link", { name });
	await expect(link).toBeVisible();
	return (await link.getAttribute("href")) ?? "";
}

test("a new Workspace starts empty, and each shows only its own Boards and Templates", async ({
	page,
}) => {
	await createBoard(page, "Garden");
	await createWorkspace(page, "Work");
	await expect(main(page).getByText("No boards yet.")).toBeVisible();
	await createBoard(page, "Launch");

	await goTo(page, "Templates");
	// Built-in Templates show in every Workspace.
	await expect(
		page.getByRole("list", { name: "Built-in templates" }),
	).toBeVisible();
	await expect(main(page).getByText("None yet.")).toBeVisible();

	await switchTo(page, "Personal");
	await goTo(page, "Boards");
	await expect(main(page).getByRole("link", { name: "Garden" })).toBeVisible();
	await expect(main(page).getByRole("link", { name: "Launch" })).toHaveCount(0);

	// The server renders the Workspace last used.
	await switchTo(page, "Work");
	const html = await (await page.request.get("/")).text();
	expect(html).toContain("Launch");
	expect(html).not.toContain("Garden");
	await page.reload();
	await waitForHydration(page);
	await expect(main(page).getByRole("link", { name: "Launch" })).toBeVisible();
});

test("switching on a Board goes to the other Workspace's Boards, and a link back switches back", async ({
	page,
}) => {
	const garden = await createBoard(page, "Garden");
	await createWorkspace(page, "Work");
	await switchTo(page, "Personal");
	await main(page).getByRole("link", { name: "Garden" }).click();
	await expect(heading(page, "Garden")).toBeVisible();

	await switchTo(page, "Work");
	await expect(page).toHaveURL("/");
	await expect(main(page).getByText("No boards yet.")).toBeVisible();

	await page.goto(garden);
	await waitForHydration(page);
	await expect(heading(page, "Garden")).toBeVisible();
	await expectWorkspace(page, "Personal");
	await goTo(page, "Boards");
	await expect(main(page).getByRole("link", { name: "Garden" })).toBeVisible();
});

test("links to a Card and to an own Template switch to their Workspace", async ({
	page,
}) => {
	const garden = await createBoard(page, "Garden");
	await page.goto(garden);
	await waitForHydration(page);
	await addColumn(page, "To do");
	await page.getByRole("button", { name: "Add card" }).click();
	await page.getByRole("textbox", { name: "Title" }).fill("Dig");
	await page.keyboard.press("Enter");
	await page.getByRole("button", { name: /Dig/ }).click();
	await expect(page).toHaveURL(/\/cards\//);
	const card = new URL(page.url()).pathname;

	await page.goto("/templates");
	await waitForHydration(page);
	await page.getByRole("button", { name: "New" }).click();
	const dialog = page.getByRole("dialog", { name: "New template" });
	await dialog.getByLabel("Name").fill("Chores");
	await dialog.getByRole("button", { name: "Create" }).click();
	await expect(heading(page, "Chores")).toBeVisible();
	const template = new URL(page.url()).pathname;

	await createWorkspace(page, "Work");
	await expect(page).toHaveURL("/templates");

	await page.goto(template);
	await waitForHydration(page);
	await expectWorkspace(page, "Personal");

	await switchTo(page, "Work");
	await page.goto(card);
	await waitForHydration(page);
	await expectWorkspace(page, "Personal");
});

test("a Board made in one tab goes in the Workspace that tab shows", async ({
	page,
	context,
}) => {
	const other = await context.newPage();
	await other.goto("/");
	await waitForHydration(other);
	await createWorkspace(other, "Work");

	// This tab still shows Personal.
	await createBoard(page, "Garden");

	await expect(main(other).getByRole("link", { name: "Garden" })).toHaveCount(
		0,
	);
	await switchTo(other, "Personal");
	// This tab read Personal's list before the Board was made.
	await other.reload();
	await expect(main(other).getByRole("link", { name: "Garden" })).toBeVisible();
});

test("the collapsed sidebar creates and switches too", async ({
	page,
	isMobile,
}) => {
	test.skip(isMobile, "desktop layout only");
	await createBoard(page, "Garden");
	await page.getByRole("button", { name: "Collapse sidebar" }).click();

	await createWorkspace(page, "Work");
	await expect(main(page).getByText("No boards yet.")).toBeVisible();

	await switchTo(page, "Personal");
	await expect(main(page).getByRole("link", { name: "Garden" })).toBeVisible();
});
