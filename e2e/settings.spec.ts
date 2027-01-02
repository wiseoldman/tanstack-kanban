import { expect, type Page, test } from "@playwright/test";

import { linkFor, newEmail, requestLink, signIn } from "./helpers/auth";
import { clickUntil } from "./helpers/click";
import { waitForHydration } from "./helpers/hydration";
import { returnToTab } from "./helpers/navigation";
import { serverFnCalls } from "./helpers/server-calls";

// The Settings page at both viewports (playwright.config.ts runs every spec
// in a desktop and a phone project). e2e serves the app without Google or
// GitHub configured, so linking and unlinking them is covered by unit tests
// (src/features/settings/link.test.ts and SettingsPage.test.tsx).

/** The sidebar's User menu button; on phones it lives in the menu sheet. */
async function userMenu(page: Page) {
	if (await page.getByRole("button", { name: "Open menu" }).isVisible()) {
		await page.getByRole("button", { name: "Open menu" }).click();
	}
	return page.getByRole("button", { name: /^User menu for / });
}

/**
 * Saves the name. Save turns on only once React has the typed name, so the
 * fill is retried until it does: typing before hydration is lost. Each try
 * clears first, because React takes a value typed before hydration as the
 * field's own and ignores the same value typed again. The click isn't
 * retried: a second click after a slow save would find Save off again.
 */
async function rename(page: Page, name: string) {
	const field = page.getByLabel("Display name");
	const save = page.getByRole("button", { name: "Save" });
	await expect(async () => {
		await field.fill("");
		await field.fill(name);
		await expect(save).toBeEnabled({ timeout: 1_000 });
	}).toPass();
	await save.click();
	await expect(page.getByRole("status")).toHaveText("Saved.");
}

test("shows the email as text and both providers unlinked", async ({
	page,
}) => {
	const email = await signIn(page, { path: "/settings" });

	await expect(
		page.getByRole("heading", { level: 1, name: "Settings" }),
	).toBeVisible();
	// Plain text under its label, not a box that looks editable.
	await expect(page.getByRole("definition")).toHaveText(email);
	await expect(page.getByRole("textbox", { name: "Email" })).toHaveCount(0);
	const signIns = page.getByRole("list", { name: "Linked sign-ins" });
	for (const provider of ["Google", "GitHub"]) {
		await expect(
			signIns.getByRole("listitem", { name: provider }),
		).toContainText("Not linked");
	}
	// Neither provider is configured here, so there is nothing to link.
	await expect(signIns.getByRole("button")).toHaveCount(0);
});

test("a new display name shows in the User menu, and stays after a reload", async ({
	page,
}) => {
	await signIn(page, { path: "/settings" });

	await rename(page, "  Ada Lovelace  ");

	await expect(await userMenu(page)).toHaveAccessibleName(
		"User menu for Ada Lovelace",
	);
	await page.reload();
	await expect(page.getByLabel("Display name")).toHaveValue("Ada Lovelace");
	await expect(await userMenu(page)).toHaveAccessibleName(
		"User menu for Ada Lovelace",
	);
});

test("the settings are in the server's HTML, and aren't fetched again on load", {
	tag: "@desktop-only",
}, async ({ page }) => {
	const email = await signIn(page);
	const html = await (await page.request.get("/settings")).text();
	expect(html).toMatch(new RegExp(`<dd[^>]*>${email}</dd>`));

	const calls = serverFnCalls(page);
	await page.goto("/settings");
	await waitForHydration(page);
	await page.waitForLoadState("networkidle");

	await expect(page.getByRole("definition")).toHaveText(email);
	expect(calls).toEqual([]);
});

test("a name changed in another tab shows on coming back, once 30 seconds have passed", {
	tag: "@desktop-only",
}, async ({ page, context }) => {
	await page.clock.install();
	const email = await signIn(page, { path: "/settings" });
	const field = page.getByLabel("Display name");
	const other = await context.newPage();
	await other.goto("/settings");
	await rename(other, "Grace Hopper");

	// Still fresh: coming back fetches nothing.
	const calls = serverFnCalls(page);
	await returnToTab(page);
	await page.waitForLoadState("networkidle");
	expect(calls).toEqual([]);
	await expect(field).toHaveValue(email.slice(0, email.indexOf("@")));

	// A refresh that fails leaves the page as it was.
	await page.clock.fastForward("00:31");
	await page.route("**/_serverFn/**", (route) => route.abort());
	const failed = page.waitForEvent("requestfailed");
	await returnToTab(page);
	await failed;
	await expect(field).toHaveValue(email.slice(0, email.indexOf("@")));

	await page.unroute("**/_serverFn/**");
	await returnToTab(page);

	await expect(field).toHaveValue("Grace Hopper");
});

test("offline, a rename fails at once and isn't sent later, and leaving the page doesn't hang", async ({
	page,
	context,
	isMobile,
}) => {
	const email = await signIn(page, { path: "/settings" });
	const field = page.getByLabel("Display name");

	await context.setOffline(true);
	await field.fill("Never saved");
	await page.getByRole("button", { name: "Save" }).click();
	await expect(page.getByRole("alert")).toHaveText("Failed to fetch");
	await expect(field).toHaveValue("Never saved");

	const calls = serverFnCalls(page);
	await context.setOffline(false);
	await page.waitForLoadState("networkidle");
	expect(calls).toEqual([]);
	await page.reload();
	await expect(field).toHaveValue(email.slice(0, email.indexOf("@")));

	await waitForHydration(page);
	await context.setOffline(true);
	if (isMobile) await page.getByRole("button", { name: "Open menu" }).click();
	await page.getByRole("link", { name: "Templates" }).click();
	await expect(page.getByText("Something went wrong!")).toBeVisible();
});

test("deleting the account leaves nothing of it for the next User in the same tab", async ({
	page,
}) => {
	const next = newEmail("next");
	await page.goto("/sign-in");
	await requestLink(page, next);
	const email = await signIn(page, { path: "/settings" });

	await page.getByRole("button", { name: "Delete account" }).click();
	const dialog = page.getByRole("alertdialog");
	await dialog.getByLabel(`Type ${email} to confirm`).fill(email);
	await dialog.getByRole("button", { name: "Delete account" }).click();
	await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();

	// Signs in and goes back without loading a new page, which would start
	// with an empty cache anyway.
	await page.request.get(await linkFor(page.request, next));
	await page.goBack();

	await expect(page.getByRole("definition")).toHaveText(next);
	await expect(page.getByText(email)).toHaveCount(0);
});

test("deleting the account signs out, and signing in again starts a fresh, empty User", async ({
	page,
}) => {
	const email = newEmail("delete");
	await signIn(page, { email });

	// Something to lose: a Template, a Board, and a new name.
	await page.goto("/templates");
	const newTemplate = page.getByRole("dialog", { name: "New template" });
	await expect(async () => {
		await page.getByRole("button", { name: "New" }).click();
		await expect(newTemplate).toBeVisible({ timeout: 1_000 });
	}).toPass();
	await newTemplate.getByLabel("Name").fill("Doomed template");
	await newTemplate.getByRole("button", { name: "Create" }).click();
	await expect(page).toHaveURL(/\/templates\/[0-9a-f-]+$/);
	await page.goto("/");
	const newBoard = page.getByRole("dialog", { name: "New board" });
	await expect(async () => {
		await page.getByRole("button", { name: "New" }).click();
		await expect(newBoard).toBeVisible({ timeout: 1_000 });
	}).toPass();
	await newBoard.getByLabel("Name").fill("Doomed");
	await newBoard.getByRole("button", { name: "Create" }).click();
	await expect(
		page.getByRole("main").getByRole("link", { name: "Doomed" }),
	).toBeVisible();
	await page.goto("/settings");
	await rename(page, "Soon gone");

	await page.getByRole("button", { name: "Delete account" }).click();
	const dialog = page.getByRole("alertdialog", {
		name: "Delete your account?",
	});
	const confirm = dialog.getByRole("button", { name: "Delete account" });
	await expect(confirm).toBeDisabled();
	await dialog.getByLabel(`Type ${email} to confirm`).fill(email);
	await confirm.click();

	await expect(page).toHaveURL(/\/sign-in/);
	await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
	// The old session is gone: a signed-in page sends us back to sign in.
	await page.goto("/settings");
	await expect(page).toHaveURL(/\/sign-in\?redirect=%2Fsettings/);

	await signIn(page, { email });

	await expect(page.getByText("No boards yet.")).toBeVisible();
	const defaultName = email.slice(0, email.indexOf("@"));
	await expect(await userMenu(page)).toHaveAccessibleName(
		`User menu for ${defaultName}`,
	);
	await page.goto("/templates");
	await expect(page.getByText(/^None yet\./)).toBeVisible();
});

/** The sidebar's current Workspace; on phones it lives in the menu sheet. */
async function currentWorkspace(page: Page) {
	if (await page.getByRole("button", { name: "Open menu" }).isVisible()) {
		await page.getByRole("button", { name: "Open menu" }).click();
	}
	return page.locator('[data-slot="current-workspace"]');
}

test("renaming the Workspace shows in the sidebar at once, and stays after a reload", async ({
	page,
}) => {
	await signIn(page, { path: "/settings" });
	await waitForHydration(page);
	await page.getByRole("tab", { name: "Workspace" }).click();
	await expect(page).toHaveURL(/\/settings\?tab=workspace$/);
	const field = page.getByLabel("Workspace name");
	await expect(field).toHaveValue("Personal");

	await field.fill("  Analytical Engine  ");
	await page.getByRole("button", { name: "Save" }).click();
	await expect(page.getByRole("status")).toHaveText("Saved.");

	await expect(await currentWorkspace(page)).toHaveAttribute(
		"title",
		"Analytical Engine",
	);
	await page.reload();
	await expect(field).toHaveValue("Analytical Engine");
	await expect(
		page.getByRole("tab", { name: "Workspace", selected: true }),
	).toBeVisible();
});

test("Back returns to the tab that was showing", async ({ page }) => {
	await signIn(page, { path: "/settings" });
	await waitForHydration(page);
	const account = page.getByRole("tab", { name: "Account", selected: true });
	const workspace = page.getByRole("tab", {
		name: "Workspace",
		selected: true,
	});
	await expect(account).toBeVisible();

	await page.getByRole("tab", { name: "Workspace" }).click();
	await expect(workspace).toBeVisible();
	await page.goBack();

	await expect(account).toBeVisible();
	await expect(page).toHaveURL(/\/settings$/);
	await page.goForward();
	await expect(workspace).toBeVisible();
});

test("the Workspace tab renames the Workspace the switcher shows", async ({
	page,
}) => {
	await signIn(page, { path: "/settings?tab=workspace" });
	await waitForHydration(page);
	const field = page.getByLabel("Workspace name");
	const switcher = await currentWorkspace(page);

	await clickUntil(switcher, page.getByRole("menu"));
	await page.getByRole("menuitem", { name: "Create workspace" }).click();
	const dialog = page.getByRole("dialog", { name: "Create workspace" });
	await dialog.getByLabel("Name").fill("Side project");
	await dialog.getByRole("button", { name: "Create" }).click();
	await expect(field).toHaveValue("Side project");
	// The switch closes the phone's sheet too; typing before that is lost.
	await expect(page.getByRole("dialog")).toHaveCount(0);

	await field.fill("Day job");
	await page.getByRole("button", { name: "Save" }).click();

	await expect(page.getByRole("status")).toHaveText("Saved.");
	await expect(await currentWorkspace(page)).toHaveAttribute(
		"title",
		"Day job",
	);
	await clickUntil(switcher, page.getByRole("menu"));
	await page.getByRole("menuitem", { name: "Personal", exact: true }).click();
	await expect(field).toHaveValue("Personal");
});
