import { expect, type Page, test } from "@playwright/test";

import { signIn } from "./helpers/auth";
import { clickUntil } from "./helpers/click";
import { addColumn } from "./helpers/columns";
import { waitForHydration } from "./helpers/hydration";

// Card links (#225): `?card=MAL-12` opens that Card over its Board, in any
// case, and so do old `?card=<id>` links. Both keep their address; a Card
// opened from the Board shows its page's instead (#314, card-page.spec.ts).
// The Card dialog's Copy link copies that one too (#313). Runs at both
// viewports; each test signs in as its own new User.

const column = (page: Page, name: string) =>
	page.getByRole("listitem", { name, exact: true });

const card = (page: Page, title: string) =>
	page
		.getByRole("list", { name: "Cards in To do", exact: true })
		.getByRole("button")
		.filter({ hasText: title });

/**
 * Signs in, makes the Board "Mobile app launch" (key MAL) with a To do
 * Column holding "Offline mode" (MAL-1) and "Store listing" (MAL-2), and
 * returns the Board's address.
 */
async function openBoard(page: Page): Promise<string> {
	await signIn(page);
	const newBoard = page.getByRole("dialog", { name: "New board" });
	await clickUntil(page.getByRole("button", { name: "New" }), newBoard);
	await newBoard.getByLabel("Name").fill("Mobile app launch");
	await newBoard.getByRole("button", { name: "Create" }).click();
	await page
		.getByRole("main")
		.getByRole("link", { name: "Mobile app launch" })
		.click();
	await expect(page.getByRole("heading", { level: 1 })).toHaveText(
		"Mobile app launch",
	);
	await addColumn(page, "To do");

	const newCard = page.getByRole("dialog", { name: "New card" });
	for (const title of ["Offline mode", "Store listing"]) {
		await clickUntil(
			column(page, "To do").getByRole("button", { name: "Add card" }),
			newCard,
		);
		const titleBox = newCard.getByRole("textbox", { name: "Title" });
		await titleBox.fill(title);
		await titleBox.press("Enter");
		await expect(newCard).toBeHidden();
		await expect(card(page, title)).toBeVisible();
	}
	return page.url();
}

test("a link with a Card identifier opens that Card, in any case, and keeps its address", {
	tag: "@desktop-only",
}, async ({ page }) => {
	const board = await openBoard(page);

	await page.goto(`${board}?card=MAL-2`);
	await expect(
		page.getByRole("dialog", { name: "Store listing" }),
	).toBeVisible();

	await page.goto(`${board}?card=mal-1`);
	const dialog = page.getByRole("dialog", { name: "Offline mode" });
	await expect(dialog).toBeVisible();
	await expect(dialog.getByText("MAL-1", { exact: true })).toBeVisible();
	await waitForHydration(page);
	expect(page.url()).toBe(`${board}?card=mal-1`);

	await page.reload();
	await expect(dialog).toBeVisible();
	await waitForHydration(page);
	expect(page.url()).toBe(`${board}?card=mal-1`);
	await page.keyboard.press("Escape");
	await expect(dialog).toBeHidden();
	await expect(page).toHaveURL(board);
});

test("a link with a Card's id still opens it", {
	tag: "@desktop-only",
}, async ({ page }) => {
	const board = await openBoard(page);

	// The id never shows on the page: read it from the save of a new title.
	await card(page, "Offline mode").click();
	const dialog = page.getByRole("dialog", { name: "Offline mode" });
	await expect(dialog).toBeVisible();
	const saved = page.waitForRequest(
		(request) =>
			request.method() === "POST" &&
			request.url().includes("/_serverFn/") &&
			(request.postData() ?? "").includes("Offline sync"),
	);
	const titleBox = dialog.getByRole("textbox", { name: "Title" });
	await titleBox.fill("Offline sync");
	await titleBox.press("Enter");
	const id = (await saved)
		.postData()
		?.match(
			/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/,
		)?.[0];
	expect(id).toBeDefined();
	await expect(
		page.getByRole("dialog", { name: "Offline sync" }),
	).toBeVisible();

	await page.goto(`${board}?card=${id}`);
	await expect(
		page.getByRole("dialog", { name: "Offline sync" }),
	).toBeVisible();
});

test("a link to no Card on the Board opens nothing and leaves the Board usable", {
	tag: "@desktop-only",
}, async ({ page }) => {
	const board = await openBoard(page);

	for (const ref of ["MAL-3", "OPS-1", "not-a-card"]) {
		await page.goto(`${board}?card=${ref}`);
		await expect(page.getByRole("heading", { level: 1 })).toHaveText(
			"Mobile app launch",
		);
		await expect(card(page, "Offline mode")).toBeVisible();
		await expect(page.getByRole("dialog")).toBeHidden();
	}

	// The Board still opens Cards.
	await clickUntil(
		card(page, "Offline mode"),
		page.getByRole("dialog", { name: "Offline mode" }),
	);
	expect(page.url()).toBe(`${board}/cards/MAL-1`);
});

test("Copy link copies the address of the Card's page and confirms it", async ({
	page,
	context,
	hasTouch,
}) => {
	await context.grantPermissions(["clipboard-read", "clipboard-write"]);
	const board = await openBoard(page);

	await card(page, "Store listing").click();
	const dialog = page.getByRole("dialog", { name: "Store listing" });
	const menuButton = dialog.getByRole("button", { name: "Card actions" });
	const copyLink = page.getByRole("menuitem", { name: "Copy link" });
	if (hasTouch) {
		await menuButton.tap();
		await copyLink.tap();
	} else {
		await menuButton.click();
		await copyLink.click();
	}

	await expect(page.getByText("Link copied")).toBeVisible();
	const link = await page.evaluate(() => navigator.clipboard.readText());
	expect(link).toBe(`${board}/cards/MAL-2`);

	// The copied link opens the Card's page.
	const other = await context.newPage();
	await other.goto(link);
	await expect(
		other.getByRole("heading", { level: 1, name: "Store listing" }),
	).toBeVisible();
});

test("a Card on a Template keeps its id in the address, also through a refresh", {
	tag: "@desktop-only",
}, async ({ page }) => {
	await signIn(page, { path: "/templates" });
	const newTemplate = page.getByRole("dialog", { name: "New template" });
	await clickUntil(page.getByRole("button", { name: "New" }), newTemplate);
	await newTemplate.getByLabel("Name").fill("Sprint");
	await newTemplate.getByRole("button", { name: "Create" }).click();
	await expect(page).toHaveURL(/\/templates\/[0-9a-f-]{36}$/);
	const template = page.url();
	await addColumn(page, "To do");
	const newCard = page.getByRole("dialog", { name: "New card" });
	await clickUntil(page.getByRole("button", { name: "Add card" }), newCard);
	const titleBox = newCard.getByRole("textbox", { name: "Title" });
	await titleBox.fill("Plan");
	await titleBox.press("Enter");
	await expect(newCard).toBeHidden();

	await card(page, "Plan").click();
	const dialog = page.getByRole("dialog", { name: "Plan" });
	await expect(dialog).toBeVisible();
	await expect(page).toHaveURL(
		new RegExp(`^${template}\\?card=[0-9a-f-]{36}$`),
	);
	const address = page.url();

	await page.reload();
	await waitForHydration(page);
	await expect(dialog).toBeVisible();
	expect(page.url()).toBe(address);
	await page.goBack();
	await expect(dialog).toBeHidden();
	await expect(page).toHaveURL(template);
});
