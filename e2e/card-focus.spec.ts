import { expect, type Page, test } from "@playwright/test";

import { signIn } from "./helpers/auth";
import { clickUntil } from "./helpers/click";
import { waitForHydration } from "./helpers/hydration";

// Where keyboard focus goes when a Card's dialog or the New card dialog closes
// (#273): back to where the User was, never to the top of the page. Runs at
// both viewports; each test signs in as its own new User.

const viewTab = (page: Page, name: "Board" | "Calendar") =>
	page
		.getByRole("tablist", { name: "View" })
		.getByRole("tab", { name, exact: true });
const calendar = (page: Page) => page.getByRole("region", { name: "Calendar" });
const cardIn = (page: Page, column: string, title: string) =>
	page
		.getByRole("list", { name: `Cards in ${column}` })
		.getByRole("button", { name: title });
const addCardIn = (page: Page, column: string) =>
	page
		.getByRole("listitem", { name: column })
		.getByRole("button", { name: "Add card" });

/** Makes an empty Board or Template with the Columns To do and Done. */
async function newPage(page: Page, kind: "board" | "template" = "board") {
	await signIn(page);
	if (kind === "template") {
		await page.goto("/templates");
		await waitForHydration(page);
	}
	const dialog = page.getByRole("dialog", { name: `New ${kind}` });
	await clickUntil(
		page.getByRole("button", { name: /^New( board)?$/ }),
		dialog,
	);
	await dialog.getByLabel("Name").fill("Garden");
	await dialog.getByRole("button", { name: "Create" }).click();
	if (kind === "board") {
		await page.getByRole("main").getByRole("link", { name: "Garden" }).click();
	}
	for (const name of ["To do", "Done"]) {
		const addColumn = page.getByRole("dialog", { name: "Add column" });
		await clickUntil(
			page.getByRole("button", { name: "Add column" }),
			addColumn,
		);
		await addColumn.getByLabel("Name").fill(name);
		await addColumn.getByRole("button", { name: "Add", exact: true }).click();
		await expect(addColumn).toBeHidden();
	}
}

/** Adds a Card to To do, due today if asked. */
async function addCard(page: Page, title: string, dueToday = false) {
	const dialog = page.getByRole("dialog", { name: "New card" });
	await addCardIn(page, "To do").click();
	await dialog.getByRole("textbox", { name: "Title" }).fill(title);
	if (dueToday) {
		await dialog.getByRole("button", { name: "Add due date" }).click();
		const picker = page.getByRole("dialog", { name: "Due date" });
		await picker.getByRole("button", { name: /^Today/ }).click();
		await expect(picker).toBeHidden();
	}
	await dialog.getByRole("button", { name: "Create card" }).click();
	await expect(dialog).toBeHidden();
}

/** The open Card's dialog, once it has focus itself (#194). */
async function openedDialog(page: Page, title: string) {
	const dialog = page.getByRole("dialog", { name: title });
	await expect(dialog).toBeFocused();
	return dialog;
}

for (const kind of ["board", "template"] as const) {
	test(`closing a Card on a ${kind} goes back to it, also moved, and to the header once deleted`, async ({
		page,
	}) => {
		await newPage(page, kind);
		await addCard(page, "Dig beds");
		await addCard(page, "Sow peas");
		const card = cardIn(page, "To do", "Sow peas");

		await card.press("Enter");
		let dialog = await openedDialog(page, "Sow peas");
		await page.keyboard.press("Escape");
		await expect(dialog).toBeHidden();
		await expect(card).toBeFocused();

		await card.click();
		dialog = await openedDialog(page, "Sow peas");
		await dialog.getByRole("button", { name: "Close" }).click();
		await expect(card).toBeFocused();

		await card.click();
		dialog = await openedDialog(page, "Sow peas");
		// Radix misses a click outside in a dialog's first frames.
		await dialog.evaluate((element) =>
			Promise.all(element.getAnimations().map((a) => a.finished)),
		);
		await page.mouse.click(5, 5);
		await expect(dialog).toBeHidden();
		await expect(card).toBeFocused();

		await card.click();
		dialog = await openedDialog(page, "Sow peas");
		await dialog.getByRole("button", { name: "Move to" }).click();
		await page.getByRole("menuitemradio", { name: "Done" }).click();
		await expect(dialog.getByText("In Done")).toBeVisible();
		await page.keyboard.press("Escape");
		const moved = cardIn(page, "Done", "Sow peas");
		await expect(moved).toBeFocused();
		await expect(moved).toBeInViewport();

		await moved.press("Enter");
		dialog = await openedDialog(page, "Sow peas");
		await dialog.getByRole("button", { name: "Delete card" }).click();
		await page
			.getByRole("alertdialog")
			.getByRole("button", { name: "Delete" })
			.click();
		await expect(dialog).toBeHidden();
		await expect(
			kind === "board"
				? viewTab(page, "Board")
				: page.getByRole("button", { name: "Template actions" }),
		).toBeFocused();
	});
}

test("closing a Card in the calendar goes back to it, or to the view tab once it is due in another month", async ({
	page,
}) => {
	await newPage(page);
	await addCard(page, "Sow peas", true);
	await viewTab(page, "Calendar").click();
	const card = calendar(page).getByRole("button", { name: "Sow peas" });

	await card.press("Enter");
	const dialog = await openedDialog(page, "Sow peas");
	await page.keyboard.press("Escape");
	await expect(dialog).toBeHidden();
	await expect(card).toBeFocused();

	/** Picks a new due date and closes the Card, maybe before it is saved. */
	async function changeDueDate(day: RegExp, nextMonth: boolean) {
		await card.press("Enter");
		await dialog.getByRole("button", { name: /^(Due|Overdue): / }).click();
		const picker = page.getByRole("dialog", { name: "Due date" });
		if (nextMonth) {
			await picker
				.getByRole("button", { name: "Go to the Next Month" })
				.click();
		}
		await picker.getByRole("button", { name: day }).click();
		await expect(picker).toBeHidden();
		await page.keyboard.press("Escape");
		await expect(dialog).toBeHidden();
	}

	// To another day of this month: the 10th, or the 20th on the 10th itself.
	const other = await page.evaluate(() =>
		new Date().getDate() === 10 ? "20" : "10",
	);
	await changeDueDate(new RegExp(` ${other}th, `), false);
	await expect(
		calendar(page)
			.getByRole("listitem")
			.filter({ has: page.locator(`time[datetime$="-${other}"]`) })
			.getByRole("button", { name: "Sow peas" }),
	).toBeFocused();

	await changeDueDate(/ 16th, /, true);
	await expect(card).toBeHidden();
	await expect(viewTab(page, "Calendar")).toBeFocused();
});

test("closing a Card opened from a day's list goes back to its “more” button", async ({
	page,
	isMobile,
}) => {
	test.skip(isMobile, "A phone's list shows every Card.");
	await newPage(page);
	const titles = ["One", "Two", "Three", "Four"];
	for (const title of titles) await addCard(page, title, true);
	await page.setViewportSize({ width: 1280, height: 560 });
	await viewTab(page, "Calendar").click();
	const more = calendar(page).getByRole("button", { name: /^\+\d more/ });

	// One fits in the day itself, and Four doesn't.
	for (const title of ["One", "Four"]) {
		await more.press("Enter");
		await page
			.getByRole("dialog", { name: /^Cards due / })
			.getByRole("button", { name: title })
			.click();
		const dialog = await openedDialog(page, title);
		await page.keyboard.press("Escape");
		await expect(dialog).toBeHidden();
		await expect(more).toBeFocused();
	}
});

test("closing a Card opened from a link goes to the Card", async ({ page }) => {
	await newPage(page);
	await addCard(page, "Sow peas");
	const card = cardIn(page, "To do", "Sow peas");
	await card.click();
	await openedDialog(page, "Sow peas");
	await page.reload();
	await waitForHydration(page);

	const dialog = await openedDialog(page, "Sow peas");
	await page.keyboard.press("Escape");
	await expect(dialog).toBeHidden();
	await expect(card).toBeFocused();
});

test("closing the New card dialog goes back to its Add card button", async ({
	page,
}) => {
	await newPage(page);
	const button = addCardIn(page, "Done");
	const dialog = page.getByRole("dialog", { name: "New card" });

	await button.click();
	await dialog.getByRole("button", { name: "Cancel" }).click();
	await expect(dialog).toBeHidden();
	await expect(button).toBeFocused();

	await button.press("Enter");
	await dialog.getByRole("textbox", { name: "Title" }).fill("Sow peas");
	await page.keyboard.press("Enter");
	await expect(cardIn(page, "Done", "Sow peas")).toBeVisible();
	await expect(button).toBeFocused();
});
