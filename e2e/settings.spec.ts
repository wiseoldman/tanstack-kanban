import { expect, type Page, test } from "@playwright/test";

import { newEmail, signIn } from "./helpers/auth";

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
