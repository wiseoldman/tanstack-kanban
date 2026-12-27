import { expect, type Page, test } from "@playwright/test";

import { linkFor, newEmail, requestLink, signIn } from "./helpers/auth";
import { clickUntil } from "./helpers/click";
import { addColumn } from "./helpers/columns";
import { waitForHydration } from "./helpers/hydration";

// A Card's own page (#313), /boards/<id>/cards/MAL-1: opening it, editing
// everything on it, leaving it with text that isn't saved, deleting the Card,
// and what isn't found. And its address while the Card's dialog is open over
// the Board (#314). Runs at both viewports; each test signs in as its own
// new User.

/** Signs in and makes the Board "Mobile app launch" (key MAL) with a Card. */
async function makeBoard(page: Page, email = newEmail()): Promise<string> {
	await signIn(page, { email });
	const newBoard = page.getByRole("dialog", { name: "New board" });
	await clickUntil(page.getByRole("button", { name: "New" }), newBoard);
	await newBoard.getByLabel("Name").fill("Mobile app launch");
	await newBoard.getByRole("button", { name: "Create" }).click();
	await page
		.getByRole("main")
		.getByRole("link", { name: "Mobile app launch" })
		.click();
	await expect(heading(page)).toHaveText("Mobile app launch");
	await addColumn(page, "To do");
	await addColumn(page, "Done");
	const newCard = page.getByRole("dialog", { name: "New card" });
	await clickUntil(
		page
			.getByRole("listitem", { name: "To do", exact: true })
			.getByRole("button", { name: "Add card" }),
		newCard,
	);
	const title = newCard.getByRole("textbox", { name: "Title" });
	await title.fill("Offline mode");
	await title.press("Enter");
	await expect(newCard).toBeHidden();
	await expect(cardIn(page, "To do")).toHaveText(/Offline mode/);
	return page.url();
}

async function openPage(page: Page, address: string) {
	const response = await page.goto(address);
	await waitForHydration(page);
	return response;
}

const heading = (page: Page) => page.getByRole("heading", { level: 1 });
const cardIn = (page: Page, column: string) =>
	page
		.getByRole("list", { name: `Cards in ${column}`, exact: true })
		.getByRole("button");
const titleBox = (page: Page) => page.getByRole("textbox", { name: "Title" });
const description = (page: Page) =>
	page.getByRole("textbox", { name: "Description" });
const backToBoard = (page: Page) =>
	page.getByRole("link", { name: "Mobile app launch" });

/** How far the page scrolls sideways, in pixels. */
const overflow = (page: Page) =>
	page.evaluate(
		() =>
			document.documentElement.scrollWidth -
			document.documentElement.clientWidth,
	);

/** Waits for the change just made to reach the server. */
const saved = (page: Page) =>
	page.waitForResponse(
		(response) =>
			response.request().method() === "POST" &&
			response.url().includes("/_serverFn/") &&
			response.ok(),
	);

test("opens the Card, in any case, with one heading and no sideways scrolling", async ({
	page,
}) => {
	const board = await makeBoard(page);

	const response = await openPage(page, `${board}/cards/mal-1`);

	expect(response?.status()).toBe(200);
	await expect(page).toHaveTitle("MAL-1 Offline mode · TanStack Kanban");
	await expect(heading(page)).toHaveText("Offline mode");
	await expect(heading(page)).toHaveCount(1);
	await expect(page.getByText("MAL-1", { exact: true })).toBeVisible();
	await expect(page.getByRole("dialog")).toBeHidden();
	for (const width of [page.viewportSize()?.width ?? 0, 320]) {
		await page.setViewportSize({ width, height: 700 });
		expect(await overflow(page), `at ${width}px`).toBe(0);
	}

	await backToBoard(page).click();
	await expect(page).toHaveURL(board);
	await expect(cardIn(page, "To do")).toHaveText(/Offline mode/);
});

test("changes everything, and keeps it after a reload and on the Board", async ({
	page,
}) => {
	const board = await makeBoard(page);
	await openPage(page, `${board}/cards/MAL-1`);

	let save = saved(page);
	await titleBox(page).fill("Offline sync");
	await titleBox(page).press("Enter");
	await save;
	await expect(heading(page)).toHaveText("Offline sync");
	await expect(page).toHaveTitle(/^MAL-1 Offline sync/);

	await description(page).click();
	await page.keyboard.type("Queue the edits.");
	save = saved(page);
	await titleBox(page).focus();
	await save;

	save = saved(page);
	await page.getByRole("button", { name: "Column: To do" }).click();
	await page.getByRole("menuitemradio", { name: "Done" }).click();
	await save;

	await page.getByRole("button", { name: "Add labels" }).click();
	const labels = page.getByRole("dialog", { name: "Labels" });
	await labels.getByRole("textbox", { name: "New label" }).fill("Beta");
	save = saved(page);
	await labels.getByRole("textbox", { name: "New label" }).press("Enter");
	await save;
	await expect(labels.getByRole("checkbox", { name: "Beta" })).toBeChecked();
	await page.keyboard.press("Escape");
	await expect(labels).toBeHidden();

	const dueDate = page.getByRole("group", { name: "Due date" });
	await dueDate.getByRole("button").click();
	save = saved(page);
	await page.getByRole("gridcell", { name: "15" }).first().click();
	await save;
	await expect(dueDate).toContainText("15");

	await page.reload();
	await waitForHydration(page);
	await expect(titleBox(page)).toHaveValue("Offline sync");
	await expect(description(page)).toHaveText("Queue the edits.");
	await expect(
		page.getByRole("button", { name: "Column: Done" }),
	).toBeVisible();
	await expect(
		page.getByRole("button", { name: "Labels: Beta" }),
	).toBeVisible();
	await expect(dueDate).toContainText("15");

	await backToBoard(page).click();
	await expect(cardIn(page, "Done")).toHaveText(/Offline sync/);
	await expect(cardIn(page, "Done")).toContainText("Beta");
	await expect(cardIn(page, "Done")).toContainText("15");
});

test("Back saves the title still being typed, and closing the tab asks first", async ({
	page,
}) => {
	const board = await makeBoard(page);
	await openPage(page, `${board}/cards/MAL-1`);
	await backToBoard(page).click();
	await expect(cardIn(page, "To do")).toBeVisible();
	await page.goBack();
	await titleBox(page).fill("Offline sync");

	const asked = page.waitForEvent("dialog");
	// Refused below, so it never finishes: not awaited.
	void page.reload().catch(() => null);
	const question = await asked;
	expect(question.type()).toBe("beforeunload");
	await question.dismiss();
	await expect(titleBox(page)).toHaveValue("Offline sync");

	await page.goForward();
	await expect(page).toHaveURL(board);
	await expect(cardIn(page, "To do")).toHaveText(/Offline sync/);
});

test("asks before leaving a description that is too long to save", async ({
	page,
}) => {
	const board = await makeBoard(page);
	await openPage(page, `${board}/cards/MAL-1`);
	await description(page).click();
	await page.evaluate((text) => {
		const clipboardData = new DataTransfer();
		clipboardData.setData("text/plain", text);
		document.activeElement?.dispatchEvent(
			new ClipboardEvent("paste", { clipboardData, bubbles: true }),
		);
	}, "x".repeat(10_001));
	await expect(page.getByText("1 character too long.")).toBeVisible();
	// All one word, which wraps.
	expect(await overflow(page)).toBe(0);

	const question = page.getByRole("alertdialog", {
		name: "Leave without saving?",
	});
	await backToBoard(page).click();
	await expect(question).toBeVisible();
	await question.getByRole("button", { name: "Stay" }).click();
	await expect(question).toBeHidden();
	await expect(description(page)).toBeFocused();
	expect(page.url()).toBe(`${board}/cards/MAL-1`);

	await backToBoard(page).click();
	await question.getByRole("button", { name: "Leave" }).click();
	await expect(page).toHaveURL(board);
});

test("deletes the Card from the keyboard, after asking, and goes to the Board", async ({
	page,
}) => {
	const board = await makeBoard(page);
	await openPage(page, `${board}/cards/MAL-1`);
	const menuButton = page.getByRole("button", { name: "Card actions" });
	const remove = page.getByRole("menuitem", { name: "Delete card" });
	const question = page.getByRole("alertdialog", { name: "Delete this card?" });
	const ask = async () => {
		await menuButton.press("Enter");
		await expect(
			page.getByRole("menuitem", { name: "Copy link" }),
		).toBeFocused();
		await page.keyboard.press("ArrowDown");
		await expect(remove).toBeFocused();
		await page.keyboard.press("Enter");
		await expect(question).toBeVisible();
	};

	await ask();
	await question.getByRole("button", { name: "Cancel" }).press("Enter");
	await expect(question).toBeHidden();
	await expect(menuButton).toBeFocused();

	await ask();
	await question.getByRole("button", { name: "Delete" }).press("Enter");
	await expect(page).toHaveURL(board);
	await expect(heading(page)).toHaveText("Mobile app launch");
	await expect(cardIn(page, "To do")).toHaveCount(0);

	const response = await openPage(page, `${board}/cards/MAL-1`);
	expect(response?.status()).toBe(404);
});

test("Copy link copies the page's address", async ({ page, context }) => {
	await context.grantPermissions(["clipboard-read", "clipboard-write"]);
	const board = await makeBoard(page);
	await openPage(page, `${board}/cards/mal-1`);

	await page.getByRole("button", { name: "Card actions" }).click();
	await page.getByRole("menuitem", { name: "Copy link" }).click();

	await expect(page.getByText("Link copied")).toBeVisible();
	expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
		`${board}/cards/MAL-1`,
	);
});

test("an unknown Card, a missing Board and another User's are 404s", async ({
	page,
	browser,
}) => {
	const board = await makeBoard(page);

	const noCard = await openPage(page, `${board}/cards/MAL-9`);
	expect(noCard?.status()).toBe(404);
	await expect(heading(page)).toHaveText("Card not found");
	await backToBoard(page).click();
	await expect(page).toHaveURL(board);

	const other = await browser.newPage();
	await signIn(other);
	const missing = `${new URL(board).origin}/boards/00000000-0000-4000-8000-000000000000`;
	for (const address of [board, missing]) {
		const response = await openPage(other, `${address}/cards/MAL-1`);
		expect(response?.status()).toBe(404);
		await expect(heading(other)).toHaveText("Board not found");
		expect(await other.content()).not.toMatch(/Mobile app launch|Offline mode/);
	}
	await other.close();
});

test("signed out, the address goes to sign-in and back to the Card", async ({
	page,
	browser,
}) => {
	const email = newEmail();
	const address = `${await makeBoard(page, email)}/cards/MAL-1`;

	const other = await browser.newPage();
	await other.goto(address);
	await expect(other).toHaveURL(/\/sign-in\?redirect=/);
	await requestLink(other, email);
	await other.goto(await linkFor(other.request, email));
	await expect(other).toHaveURL(address);
	await expect(heading(other)).toHaveText("Offline mode");
	await other.close();
});

/** Everything the page complained about, hydration mismatches included. */
function complaints(page: Page): string[] {
	const seen: string[] = [];
	page.on("pageerror", (error) => seen.push(error.message));
	page.on("console", (message) => {
		if (message.type() === "error") seen.push(message.text());
	});
	return seen;
}

const dialog = (page: Page) =>
	page.getByRole("dialog", { name: "Offline mode" });

test("an open Card shows its page's address, through Back and Forward", async ({
	page,
}) => {
	const board = await makeBoard(page);
	const address = `${board}/cards/MAL-1`;

	await cardIn(page, "To do").click();
	await expect(dialog(page)).toBeVisible();
	await expect(page).toHaveURL(address);

	await page.goBack();
	await expect(dialog(page)).toBeHidden();
	await expect(page).toHaveURL(board);
	await expect(cardIn(page, "To do")).toBeFocused();

	await page.goForward();
	await expect(dialog(page)).toBeVisible();
	await expect(page).toHaveURL(address);

	// Closing replaces the entry: Back goes past it, not to the Card.
	await page.keyboard.press("Escape");
	await expect(dialog(page)).toBeHidden();
	await expect(page).toHaveURL(board);
	await expect(cardIn(page, "To do")).toBeFocused();
	await page.goBack();
	await expect(page).toHaveURL(board);
	await expect(dialog(page)).toBeHidden();
	await page.goBack();
	await expect(page).toHaveURL("/");
});

test("a refresh with the dialog open shows the Card's page, and Back the Board", async ({
	page,
	context,
}) => {
	const errors = complaints(page);
	const board = await makeBoard(page);
	const address = `${board}/cards/MAL-1`;
	await cardIn(page, "To do").click();
	await expect(dialog(page)).toBeVisible();
	await expect(page).toHaveURL(address);

	const other = await context.newPage();
	await openPage(other, page.url());
	await expect(heading(other)).toHaveText("Offline mode");
	await expect(other.getByRole("dialog")).toBeHidden();
	await other.close();

	await page.reload();
	await waitForHydration(page);
	await expect(heading(page)).toHaveText("Offline mode");
	await expect(page.getByRole("dialog")).toBeHidden();
	await expect(page).toHaveURL(address);

	await page.goBack();
	await expect(page).toHaveURL(board);
	await expect(cardIn(page, "To do")).toHaveText(/Offline mode/);
	await expect(page.getByRole("dialog")).toBeHidden();
	expect(errors).toEqual([]);
});

test("changing the Card in the dialog keeps the address", async ({ page }) => {
	const board = await makeBoard(page);
	const address = `${board}/cards/MAL-1`;
	await cardIn(page, "To do").click();
	await expect(dialog(page)).toBeVisible();

	let save = saved(page);
	await titleBox(page).fill("Offline sync");
	await titleBox(page).press("Enter");
	await save;
	await expect(
		page.getByRole("dialog", { name: "Offline sync" }),
	).toBeVisible();
	await expect(page).toHaveURL(address);

	save = saved(page);
	await page.getByRole("button", { name: "Column: To do" }).click();
	await page.getByRole("menuitemradio", { name: "Done" }).click();
	await save;
	await expect(page).toHaveURL(address);

	await page.getByRole("button", { name: "Add labels" }).click();
	const labels = page.getByRole("dialog", { name: "Labels" });
	save = saved(page);
	await labels.getByRole("textbox", { name: "New label" }).fill("Beta");
	await labels.getByRole("textbox", { name: "New label" }).press("Enter");
	await save;
	await expect(labels.getByRole("checkbox", { name: "Beta" })).toBeChecked();
	await page.keyboard.press("Escape");
	await expect(labels).toBeHidden();
	await expect(page).toHaveURL(address);

	await page.keyboard.press("Escape");
	await expect(page.getByRole("dialog")).toBeHidden();
	await expect(page).toHaveURL(board);
	await expect(cardIn(page, "Done")).toBeFocused();
});
