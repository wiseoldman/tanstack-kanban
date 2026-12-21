import { expect, type Locator, type Page, test } from "@playwright/test";

import { signIn } from "./helpers/auth";

// Card links (#225): `?card=MAL-12` opens that Card over its Board, in any
// case, and opening a Card from the Board writes its identifier there, so
// the address bar is shareable. Old `?card=<id>` links still work. The Card
// dialog's Copy link copies the link. Runs at both viewports; each test
// signs in as its own new User.

/** Clicks `button` until `opened` shows: a click before hydration is lost. */
async function clickUntil(button: Locator, opened: Locator) {
	await expect(async () => {
		await button.click();
		await expect(opened).toBeVisible({ timeout: 1_000 });
	}).toPass();
}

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
	const addColumn = page.getByRole("dialog", { name: "Add column" });
	await clickUntil(page.getByRole("button", { name: "Add column" }), addColumn);
	await addColumn.getByLabel("Name").fill("To do");
	await addColumn.getByRole("button", { name: "Add", exact: true }).click();
	await expect(addColumn).toBeHidden();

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

test("opening a Card puts its identifier in the URL, and Back closes it", async ({
	page,
}) => {
	const board = await openBoard(page);

	await card(page, "Store listing").click();
	await expect(
		page.getByRole("dialog", { name: "Store listing" }),
	).toBeVisible();
	expect(page.url()).toBe(`${board}?card=MAL-2`);

	await page.goBack();
	await expect(page.getByRole("dialog")).toBeHidden();
	expect(page.url()).toBe(board);
});

test("a link with a Card identifier opens that Card, in any case", async ({
	page,
}) => {
	const board = await openBoard(page);

	await page.goto(`${board}?card=MAL-2`);
	await expect(
		page.getByRole("dialog", { name: "Store listing" }),
	).toBeVisible();

	await page.goto(`${board}?card=mal-1`);
	const dialog = page.getByRole("dialog", { name: "Offline mode" });
	await expect(dialog).toBeVisible();
	await expect(dialog.getByText("MAL-1", { exact: true })).toBeVisible();
});

test("a link with a Card's id still opens it", async ({ page }) => {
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

test("a link to no Card on the Board opens nothing and leaves the Board usable", async ({
	page,
}) => {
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
	expect(page.url()).toBe(`${board}?card=MAL-1`);
});

test("Copy link copies the link to the Card and confirms it", async ({
	page,
	context,
}) => {
	await context.grantPermissions(["clipboard-read", "clipboard-write"]);
	const board = await openBoard(page);

	await card(page, "Store listing").click();
	const dialog = page.getByRole("dialog", { name: "Store listing" });
	await dialog.getByRole("button", { name: "Copy link" }).click();

	await expect(page.getByText("Link copied")).toBeVisible();
	const link = await page.evaluate(() => navigator.clipboard.readText());
	expect(link).toBe(`${board}?card=MAL-2`);

	// The copied link opens the Card afresh.
	const other = await context.newPage();
	await other.goto(link);
	await expect(
		other.getByRole("dialog", { name: "Store listing" }),
	).toBeVisible();
});
