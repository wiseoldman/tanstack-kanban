import { expect, type Locator, type Page, test } from "@playwright/test";

import { LABEL_NAME_MAX_LENGTH } from "../src/features/labels/label-text";
import { signIn } from "./helpers/auth";
import { clickUntil } from "./helpers/click";
import { addColumn } from "./helpers/columns";

// Labels on the board view (#115): manage them in the Labels panel, put
// them on Cards from the Card dialog's picker (creating one there too), see
// them as chips, and filter the board by them through `?labels=`. Runs at
// both viewports, except the phone-only layout check for long names (#183);
// each test signs in as its own new User.

/** Signs in as a new User, creates a Board with one Column of Cards, opens it. */
async function openNewBoard(page: Page, titles: string[]) {
	await signIn(page);
	const dialog = page.getByRole("dialog", { name: "New board" });
	await clickUntil(page.getByRole("button", { name: "New" }), dialog);
	await dialog.getByLabel("Name").fill("Garden");
	await dialog.getByRole("button", { name: "Create" }).click();
	await page.getByRole("main").getByRole("link", { name: "Garden" }).click();
	await expect(page.getByRole("heading", { level: 1 })).toHaveText("Garden");

	await addColumn(page, "To do");

	const panel = page.getByRole("listitem", { name: "To do", exact: true });
	const newCard = page.getByRole("dialog", { name: "New card" });
	for (const title of titles) {
		await clickUntil(panel.getByRole("button", { name: "Add card" }), newCard);
		const titleBox = newCard.getByRole("textbox", { name: "Title" });
		await titleBox.fill(title);
		await titleBox.press("Enter");
		await expect(newCard).toBeHidden();
		await expect(cardTitles(page).last()).toHaveText(title);
	}
}

/** The Card buttons in To do, top to bottom. */
const cards = (page: Page) =>
	page
		.getByRole("list", { name: "Cards in To do", exact: true })
		.getByRole("button");

/** Their titles, without the Card identifier under each (#224). */
const cardTitles = (page: Page) =>
	cards(page).locator('[data-slot="card-title"]');

const card = (page: Page, title: string) =>
	cards(page).filter({ hasText: title });

/**
 * Picks `item` from the board header's actions menu ("⋯") and waits for
 * `opened`. Clicks the menu button until the menu shows: a click before
 * hydration is lost.
 */
async function pickFromMenu(page: Page, item: string, opened: Locator) {
	const menu = page.getByRole("menu");
	await clickUntil(page.getByRole("button", { name: "Board actions" }), menu);
	await menu.getByRole("menuitem", { name: item, exact: true }).click();
	await expect(opened).toBeVisible();
}

/** Opens the Labels dialog from the board header's actions menu. */
async function openLabelsPanel(page: Page): Promise<Locator> {
	const sheet = page.getByRole("dialog", { name: "Labels" });
	await pickFromMenu(page, "Labels", sheet);
	return sheet;
}

async function addLabel(sheet: Locator, name: string) {
	await sheet.getByRole("textbox", { name: "New label" }).fill(name);
	await sheet.getByRole("button", { name: "Add", exact: true }).click();
	await expect(
		sheet.getByRole("listitem", { name, exact: true }),
	).toBeVisible();
}

/**
 * Opens the Board's Labels dialog from the Card dialog open now, with tick
 * boxes for the Card. It hides the Card dialog from the accessibility tree
 * until it closes.
 */
async function openPicker(page: Page, cardDialog: Locator): Promise<Locator> {
	await cardDialog.getByRole("button", { name: "Labels" }).click();
	const picker = page.getByRole("dialog", { name: "Labels" });
	await expect(picker).toBeVisible();
	return picker;
}

/**
 * Escape closes the Labels dialog, then the Card dialog. The Labels dialog
 * must be gone first: while it animates out it takes the second Escape too.
 */
async function closePickerThenDialog(page: Page, cardDialog: Locator) {
	await page.keyboard.press("Escape");
	await expect(page.getByRole("dialog", { name: "Labels" })).toBeHidden();
	await expect(cardDialog).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(cardDialog).toBeHidden();
}

const boardLabels = (sheet: Locator) =>
	sheet.getByRole("list", { name: "Board labels" }).getByRole("listitem");

test("manages Labels in the Labels panel", async ({ page, isMobile }) => {
	await openNewBoard(page, ["Dig beds"]);
	const sheet = await openLabelsPanel(page);
	await expect(sheet.getByText("No labels yet.")).toBeVisible();

	await addLabel(sheet, "Weeds");
	await addLabel(sheet, "Bugs");
	await addLabel(sheet, "Later");
	await expect(boardLabels(sheet)).toHaveText(["Bugs", "Later", "Weeds"]);

	// A name the Board already has, in any case, is refused.
	await sheet.getByRole("textbox", { name: "New label" }).fill("weeds");
	await sheet.getByRole("button", { name: "Add", exact: true }).click();
	await expect(sheet.getByRole("alert")).toHaveText(
		"There's already a label named “weeds”.",
	);
	await sheet.getByRole("textbox", { name: "New label" }).fill("");

	// Rename by clicking the name.
	const later = sheet.getByRole("listitem", { name: "Later", exact: true });
	const laterName = later.getByRole("button", { name: "Later", exact: true });
	const size = await laterName.evaluate((el) => getComputedStyle(el).fontSize);
	await laterName.click();
	// The same size while renaming, but at least 16px on a phone, so that iOS
	// doesn't zoom the page.
	await expect(sheet.getByRole("textbox", { name: "Label name" })).toHaveCSS(
		"font-size",
		isMobile ? "16px" : size,
	);
	await sheet.getByRole("textbox", { name: "Label name" }).fill("Someday");
	await sheet.getByRole("textbox", { name: "Label name" }).press("Enter");
	await expect(boardLabels(sheet)).toHaveText(["Bugs", "Someday", "Weeds"]);

	// Recolour from the swatch. New Labels take the next unused colour.
	await sheet.getByRole("button", { name: "Colour of Bugs: Green" }).click();
	await page.getByRole("menuitemradio", { name: "Pink" }).click();
	await expect(
		sheet.getByRole("button", { name: "Colour of Bugs: Pink" }),
	).toBeVisible();

	// Delete after confirming.
	await sheet.getByRole("button", { name: "Delete label Someday" }).click();
	const confirm = page.getByRole("alertdialog");
	await expect(confirm).toContainText("Delete the label “Someday”?");
	await confirm.getByRole("button", { name: "Delete" }).click();
	await expect(boardLabels(sheet)).toHaveText(["Bugs", "Weeds"]);

	await page.reload();
	const reopened = await openLabelsPanel(page);
	await expect(boardLabels(reopened)).toHaveText(["Bugs", "Weeds"]);
	await expect(
		reopened.getByRole("button", { name: "Colour of Bugs: Pink" }),
	).toBeVisible();
});

test("labels Cards from the picker, shows chips, and filters the board by them", async ({
	page,
}) => {
	await openNewBoard(page, ["Dig beds", "Sow peas", "Buy seeds"]);
	const sheet = await openLabelsPanel(page);
	await addLabel(sheet, "Weeds");
	await addLabel(sheet, "Urgent");
	await page.keyboard.press("Escape");
	await expect(sheet).toBeHidden();

	// Pick an existing Label for Dig beds, and create one from the picker.
	await card(page, "Dig beds").click();
	const dialog = page.getByRole("dialog", { name: "Dig beds" });
	const picker = await openPicker(page, dialog);
	await picker.getByRole("checkbox", { name: "Weeds" }).click();
	await expect(picker.getByRole("checkbox", { name: "Weeds" })).toBeChecked();
	// Create one in a colour of our choosing: it goes on the Card too.
	await picker
		.getByRole("button", { name: /^Colour of the new label/ })
		.click();
	await page.getByRole("menuitemradio", { name: "Purple" }).click();
	await addLabel(picker, "Slugs");
	await expect(picker.getByRole("checkbox", { name: "Slugs" })).toBeChecked();
	await expect(
		picker.getByRole("button", { name: "Colour of Slugs: Purple" }),
	).toBeVisible();
	// Escape closes only the Labels dialog: the Card dialog shows the chips,
	// and focus is back on its Labels button.
	await page.keyboard.press("Escape");
	await expect(picker).toBeHidden();
	await expect(dialog).toContainText("Weeds");
	await expect(dialog).toContainText("Slugs");
	await expect(dialog.getByRole("button", { name: "Labels" })).toBeFocused();
	await page.keyboard.press("Escape");
	await expect(dialog).toBeHidden();

	await card(page, "Buy seeds").click();
	const buy = page.getByRole("dialog", { name: "Buy seeds" });
	const buyPicker = await openPicker(page, buy);
	await buyPicker.getByRole("checkbox", { name: "Urgent" }).click();
	await expect(
		buyPicker.getByRole("checkbox", { name: "Urgent" }),
	).toBeChecked();
	await closePickerThenDialog(page, buy);

	// Chips on the Cards, above each Card identifier (#224).
	await expect(cards(page)).toHaveText([
		"Dig bedsSlugsWeedsGAR-1",
		"Sow peasGAR-2",
		"Buy seedsUrgentGAR-3",
	]);

	// Filter by Weeds or Urgent: it survives a reload.
	const filter = page.getByRole("button", { name: "Filter by label" });
	await filter.click();
	await page.getByRole("option", { name: "Weeds" }).click();
	await page.getByRole("option", { name: "Urgent" }).click();
	await page.keyboard.press("Escape");
	await expect(cards(page)).toHaveText([
		"Dig bedsSlugsWeedsGAR-1",
		"Buy seedsUrgentGAR-3",
	]);
	await expect(page).toHaveURL(/\?labels=[0-9a-f-]{36}(%2C|,)[0-9a-f-]{36}$/);

	await page.reload();
	await expect(filter).toHaveText("Filter (2)");
	await expect(cards(page)).toHaveText([
		"Dig bedsSlugsWeedsGAR-1",
		"Buy seedsUrgentGAR-3",
	]);

	// An unknown id in the link is ignored.
	await page.goto(`${page.url()}%2Cnot-a-label`);
	await expect(filter).toHaveText("Filter (2)");
	await expect(cards(page)).toHaveText([
		"Dig bedsSlugsWeedsGAR-1",
		"Buy seedsUrgentGAR-3",
	]);

	await clickUntil(
		page.getByRole("button", { name: "Clear filter" }),
		cards(page).filter({ hasText: "Sow peas" }),
	);
	await expect(cards(page)).toHaveText([
		"Dig bedsSlugsWeedsGAR-1",
		"Sow peasGAR-2",
		"Buy seedsUrgentGAR-3",
	]);
	await expect(page).not.toHaveURL(/labels=/);

	// Deleting a Label takes it off every Card.
	const panel = await openLabelsPanel(page);
	await panel.getByRole("button", { name: "Delete label Weeds" }).click();
	await page
		.getByRole("alertdialog")
		.getByRole("button", { name: "Delete" })
		.click();
	await expect(boardLabels(panel)).toHaveText(["Slugs", "Urgent"]);
	await page.keyboard.press("Escape");
	await expect(cards(page)).toHaveText([
		"Dig bedsSlugsGAR-1",
		"Sow peasGAR-2",
		"Buy seedsUrgentGAR-3",
	]);
});

test("Labels chosen in quick succession all count, even while the server is slow (#239)", async ({
	page,
}) => {
	await openNewBoard(page, ["Dig beds"]);
	const sheet = await openLabelsPanel(page);
	await addLabel(sheet, "Weeds");
	await addLabel(sheet, "Urgent");
	await page.keyboard.press("Escape");
	await expect(sheet).toBeHidden();

	// Each choice reloads the Board's data before the page shows it. Slow
	// that down, so the second choice comes before the page shows the first.
	await page.route("**/_serverFn/**", async (route) => {
		await new Promise((resolve) => setTimeout(resolve, 1_000));
		await route.continue();
	});
	const filter = page.getByRole("button", { name: "Filter by label" });
	await filter.click();
	await page.getByRole("option", { name: "Weeds" }).click();
	await page.getByRole("option", { name: "Urgent" }).click();
	await page.keyboard.press("Escape");

	await expect(page).toHaveURL(/\?labels=[0-9a-f-]{36}(%2C|,)[0-9a-f-]{36}$/);
	await expect(filter).toHaveText("Filter (2)");
});

/**
 * Throws unless `name`, a Label's name on a chip or a button, is cut short
 * with "…" inside `dialog`, and nothing makes the page scroll sideways.
 */
async function expectShortenedInside(
	page: Page,
	dialog: Locator,
	name: Locator,
) {
	await expect(name).toBeVisible();
	const viewport = page.viewportSize();
	if (!viewport) throw new Error("no viewport");
	const dialogBox = await dialog.boundingBox();
	const nameBox = await name.boundingBox();
	if (!dialogBox || !nameBox) throw new Error("dialog or name has no box");
	const dialogRight = dialogBox.x + dialogBox.width;
	expect(dialogRight).toBeLessThanOrEqual(viewport.width);
	expect(nameBox.x + nameBox.width).toBeLessThanOrEqual(dialogRight);
	// The text is wider than its box: `truncate` shows the "…".
	expect(
		await name.evaluate((el) => el.scrollWidth > el.clientWidth),
	).toBeTruthy();
	// Neither the page nor the dialog scrolls sideways.
	expect(
		await page.evaluate(
			() => document.documentElement.scrollWidth <= window.innerWidth,
		),
	).toBeTruthy();
	expect(
		await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth),
	).toBeTruthy();
}

/** Ticks `name` in the Labels dialog opened from `cardDialog`, then closes it. */
async function pickLabel(page: Page, cardDialog: Locator, name: string) {
	const picker = await openPicker(page, cardDialog);
	await picker.getByRole("checkbox", { name }).click();
	await expect(picker.getByRole("checkbox", { name })).toBeChecked();
	await page.keyboard.press("Escape");
	await expect(picker).toBeHidden();
}

test("shortens a long Label name with … in the Card dialogs on a phone", async ({
	page,
	isMobile,
}) => {
	test.skip(!isMobile, "phone layout only");
	// The issue's phone width (#183), a little narrower than the Pixel 7.
	await page.setViewportSize({ width: 390, height: 844 });
	// The longest name allowed, in wide letters.
	const long = "M".repeat(LABEL_NAME_MAX_LENGTH);
	await openNewBoard(page, ["Dig beds"]);
	const sheet = await openLabelsPanel(page);
	await addLabel(sheet, long);
	await page.keyboard.press("Escape");
	await expect(sheet).toBeHidden();

	// The Card dialog.
	await card(page, "Dig beds").click();
	const dialog = page.getByRole("dialog", { name: "Dig beds" });
	// Not the Card's activity, which names the Label in full.
	const chip = dialog.getByRole("group", { name: "Labels" }).getByText(long);
	await pickLabel(page, dialog, long);
	await expectShortenedInside(page, dialog, chip);
	await page.keyboard.press("Escape");
	await expect(dialog).toBeHidden();
	// Opening a Card that already carries it.
	await card(page, "Dig beds").click();
	await expectShortenedInside(page, dialog, chip);
	await page.keyboard.press("Escape");
	await expect(dialog).toBeHidden();

	// The New card dialog, after picking the same Label.
	const panel = page.getByRole("listitem", { name: "To do", exact: true });
	const newCard = page.getByRole("dialog", { name: "New card" });
	await clickUntil(panel.getByRole("button", { name: "Add card" }), newCard);
	await pickLabel(page, newCard, long);
	// Its Labels button shows the name instead of a chip.
	const button = newCard.getByRole("button", { name: `Labels: ${long}` });
	await expect(button).toBeFocused();
	await expectShortenedInside(page, newCard, button.getByText(long));
});

test("keeps the ticks left after clicking faster than they save", async ({
	page,
}) => {
	await openNewBoard(page, ["Dig beds"]);
	const sheet = await openLabelsPanel(page);
	await addLabel(sheet, "Bugs");
	await addLabel(sheet, "Later");
	await addLabel(sheet, "Weeds");
	await page.keyboard.press("Escape");
	await expect(sheet).toBeHidden();

	await card(page, "Dig beds").click();
	const dialog = page.getByRole("dialog", { name: "Dig beds" });
	const picker = await openPicker(page, dialog);
	const box = (name: string) => picker.getByRole("checkbox", { name });

	// Hold every save back, so each click is made before the last one saved.
	let release = () => {};
	const released = new Promise<void>((resolve) => {
		release = resolve;
	});
	await page.route("**/_serverFn/**", async (route) => {
		if (route.request().method() === "POST") await released;
		await route.continue();
	});

	// One box on, off, on; then two more one after another, and one off again.
	for (const name of ["Bugs", "Bugs", "Bugs", "Later", "Weeds", "Later"]) {
		await box(name).click();
	}
	await expect(box("Bugs")).toBeChecked();
	await expect(box("Later")).not.toBeChecked();
	await expect(box("Weeds")).toBeChecked();
	// The chips on the Card behind the dialogs follow before anything is saved.
	const face = page
		.getByRole("list", { name: "Cards in To do", includeHidden: true })
		.getByRole("button", { includeHidden: true });
	await expect(face).toHaveText("Dig bedsBugsWeedsGAR-1");

	let saved = 0;
	page.on("response", (response) => {
		if (response.request().method() === "POST") saved++;
	});
	release();
	await expect.poll(() => saved).toBe(6);
	await expect(box("Bugs")).toBeChecked();
	await expect(box("Later")).not.toBeChecked();
	await expect(box("Weeds")).toBeChecked();

	// What the server holds: the open Card is in the URL, so close it first.
	await closePickerThenDialog(page, dialog);
	await page.reload();
	await expect(cards(page)).toHaveText(["Dig bedsBugsWeedsGAR-1"]);
});
