import { expect, type Locator, type Page, test } from "@playwright/test";

import { signIn } from "./helpers/auth";
import { dialogLink } from "./helpers/card-link";
import { clickUntil } from "./helpers/click";
import { addColumn } from "./helpers/columns";
import { pickUpWithKeyboard } from "./helpers/drag";
import { waitForHydration } from "./helpers/hydration";

// Due dates (#264): a Card on a Board gets a day, shown under its Labels and
// red once that day has passed. The browser is in a time zone the server is
// never in, so a "today" the server worked out itself would be wrong. Runs
// at both viewports; each test signs in as its own new User.

test.use({ timezoneId: "Pacific/Auckland" });

/**
 * Tailwind's red-700 and red-400: 6.4:1 on a Card in light and 5.5:1 in dark,
 * and still over 4.5:1 on a hovered one.
 */
const OVERDUE_RED = {
	light: "oklch(0.505 0.213 27.518)",
	dark: "oklch(0.704 0.191 22.216)",
};

const card = (page: Page, title: string) =>
	page
		.getByRole("list", { name: "Cards in To do", exact: true })
		.getByRole("button")
		.filter({ hasText: title });

const picker = (page: Page) => page.getByRole("dialog", { name: "Due date" });

/** Everything the page complained about, hydration mismatches included. */
function complaints(page: Page): string[] {
	const seen: string[] = [];
	page.on("pageerror", (error) => seen.push(error.message));
	page.on("console", (message) => {
		if (message.type() === "error") seen.push(message.text());
	});
	return seen;
}

/** The 15th of the month `months` from now, as the browser sees it. */
function the15th(page: Page, months: number) {
	return page.evaluate((months) => {
		const now = new Date();
		const day = new Date(now.getFullYear(), now.getMonth() + months, 15);
		const month = day.toLocaleString("en-US", { month: "short" });
		const year =
			day.getFullYear() === now.getFullYear() ? "" : ` ${day.getFullYear()}`;
		const two = (n: number) => String(n).padStart(2, "0");
		return {
			iso: `${day.getFullYear()}-${two(day.getMonth() + 1)}-15`,
			text: `15 ${month}${year}`,
		};
	}, months);
}

async function newBoard(page: Page) {
	await signIn(page);
	const dialog = page.getByRole("dialog", { name: "New board" });
	await clickUntil(page.getByRole("button", { name: "New" }), dialog);
	await dialog.getByLabel("Name").fill("Garden");
	await dialog.getByRole("button", { name: "Create" }).click();
	await page.getByRole("main").getByRole("link", { name: "Garden" }).click();
	await addColumn(page, "To do");
}

/** Opens the New card dialog from the Column's Add card, with a title in it. */
async function openNewCard(
	page: Page,
	title: string,
	columnName = "To do",
): Promise<Locator> {
	const dialog = page.getByRole("dialog", { name: "New card" });
	const column = page.getByRole("listitem", { name: columnName, exact: true });
	await clickUntil(column.getByRole("button", { name: "Add card" }), dialog);
	await dialog.getByRole("textbox", { name: "Title" }).fill(title);
	return dialog;
}

test("set in the New card dialog, then changed and cleared in the Card dialog", async ({
	page,
}) => {
	const errors = complaints(page);
	await newBoard(page);
	const next = await the15th(page, 1);

	const newCard = await openNewCard(page, "Sow peas");
	await newCard.getByRole("button", { name: "Add due date" }).click();
	await picker(page)
		.getByRole("button", { name: "Go to the Next Month" })
		.click();
	await picker(page)
		.getByRole("button", { name: / 15th, / })
		.click();
	await expect(picker(page)).toBeHidden();
	await newCard.getByRole("button", { name: "Create card" }).click();
	await expect(newCard).toBeHidden();

	const face = card(page, "Sow peas");
	await expect(face).toContainText(`Due: ${next.text}`);
	await expect(face.locator("time")).toHaveAttribute("datetime", next.iso);

	// The Card looks the same while it is dragged.
	await face.focus();
	await pickUpWithKeyboard(page, /^Picked up card Sow peas|is over position 1/);
	await expect(page.locator(".card-lifted")).toContainText(next.text);
	await page.keyboard.press("Escape");
	await expect(page.locator(".card-lifted")).toHaveCount(0);

	// Another day.
	await face.click();
	const dialog = page.getByRole("dialog", { name: "Sow peas" });
	const due = dialog.getByRole("button", { name: /^Due: / });
	await due.click();
	await picker(page)
		.getByRole("button", { name: / 16th, / })
		.click();
	await expect(picker(page)).toBeHidden();
	const changed = next.text.replace("15", "16");
	await expect(due).toContainText(changed);
	await expect(page.locator("li time")).toHaveText(changed);

	// The server doesn't know this time zone, and must not guess.
	await page.goto(dialogLink(page));
	await waitForHydration(page);
	await expect(dialog.getByRole("button", { name: /^Due: / })).toContainText(
		changed,
	);

	await due.click();
	await picker(page).getByRole("button", { name: "Clear due date" }).click();
	await expect(
		dialog.getByRole("button", { name: "Add due date" }),
	).toBeVisible();
	await expect(page.locator("li time")).toHaveCount(0);
	// It keeps a `?card=` address, so a refresh opens the dialog again.
	await page.reload();
	await waitForHydration(page);
	await expect(
		dialog.getByRole("button", { name: "Add due date" }),
	).toBeVisible();

	expect(errors).toEqual([]);
});

test("a passed due date is overdue, in words and in red", async ({ page }) => {
	const errors = complaints(page);
	await newBoard(page);
	const past = await the15th(page, -1);

	const newCard = await openNewCard(page, "Dig beds");
	await newCard.getByRole("button", { name: "Add due date" }).click();
	await picker(page)
		.getByRole("button", { name: "Go to the Previous Month" })
		.click();
	await picker(page)
		.getByRole("button", { name: / 15th, / })
		.click();
	await newCard.getByRole("button", { name: "Create card" }).click();
	await expect(newCard).toBeHidden();

	const face = card(page, "Dig beds");
	await expect(face).toHaveAccessibleName(new RegExp(`Overdue: ${past.text}`));
	await page.reload();
	await waitForHydration(page);
	await expect(face).toContainText(`Overdue: ${past.text}`);
	const dueDate = face.locator("[data-overdue]");
	await expect(dueDate).toBeVisible();
	for (const scheme of ["light", "dark"] as const) {
		await page.emulateMedia({ colorScheme: scheme });
		await expect
			.poll(() => dueDate.evaluate((el) => getComputedStyle(el).color))
			.toBe(OVERDUE_RED[scheme]);
	}

	expect(errors).toEqual([]);
});

test("works with the keyboard alone", async ({ page }) => {
	await newBoard(page);
	const newCard = await openNewCard(page, "Water beds");
	const add = newCard.getByRole("button", { name: "Add due date" });
	await add.focus();
	await add.press("Enter");
	// The calendar opens on today.
	await expect(
		picker(page).getByRole("button", { name: /^Today/ }),
	).toBeFocused();
	await page.keyboard.press("ArrowDown");
	await page.keyboard.press("Enter");
	await expect(picker(page)).toBeHidden();
	await newCard.getByRole("textbox", { name: "Title" }).press("Enter");
	await expect(newCard).toBeHidden();

	await card(page, "Water beds").press("Enter");
	const dialog = page.getByRole("dialog", { name: "Water beds" });
	const due = dialog.getByRole("button", { name: /^Due: / });
	await due.press("Enter");
	// This time it opens on the picked day.
	await expect(
		picker(page).getByRole("button", { name: /, selected$/ }),
	).toBeFocused();
	const clear = picker(page).getByRole("button", { name: "Clear due date" });
	await page.keyboard.press("Tab");
	await expect(clear).toBeFocused();
	await page.keyboard.press("Enter");
	await expect(
		dialog.getByRole("button", { name: "Add due date" }),
	).toBeFocused();
	await page.keyboard.press("Escape");
	await expect(dialog).toBeHidden();
	await expect(card(page, "Water beds").locator("time")).toHaveCount(0);
});

test("Clear due date stays on screen on a short screen, and today isn't overdue", async ({
	page,
}) => {
	await newBoard(page);
	const newCard = await openNewCard(page, "Water beds");
	await newCard.getByRole("button", { name: "Add due date" }).click();
	await picker(page)
		.getByRole("button", { name: /^Today/ })
		.click();
	await newCard.getByRole("button", { name: "Create card" }).click();
	await expect(newCard).toBeHidden();
	await expect(card(page, "Water beds")).toContainText(/Due: /);

	await page.setViewportSize({ width: 390, height: 560 });
	await card(page, "Water beds").click();
	const dialog = page.getByRole("dialog", { name: "Water beds" });
	await dialog.getByRole("button", { name: /^Due: / }).click();
	await expect(
		picker(page).getByRole("button", { name: "Clear due date" }),
	).toBeInViewport({ ratio: 1 });
});

// The words for screen readers are placed absolutely, so in a Column scrolled
// out of sight they once widened the page. Whatever then locked scrolling took
// the extra width for a scrollbar and squeezed the page into a narrow strip.
test("a due date in a Column out of sight doesn't widen the page on a phone", async ({
	page,
	isMobile,
}) => {
	test.skip(!isMobile, "phone layout only");
	await newBoard(page);
	await addColumn(page, "Doing");
	await addColumn(page, "Done");
	const newCard = await openNewCard(page, "Sow peas", "Done");
	await newCard.getByRole("button", { name: "Add due date" }).click();
	await picker(page)
		.getByRole("button", { name: /^Today/ })
		.click();
	await newCard.getByRole("button", { name: "Create card" }).click();
	await expect(newCard).toBeHidden();

	// Back to the first Column, with the Card's far off to the right.
	await page.getByRole("tab", { name: "To do", exact: true }).click();
	await expect(
		page.getByRole("listitem", { name: "To do", exact: true }),
	).toBeInViewport({ ratio: 1 });
	const dueDate = page.locator("li time");
	await expect(dueDate).toHaveCount(1);
	await expect(dueDate).not.toBeInViewport();

	const viewportWidth = page.viewportSize()?.width ?? 0;
	const measureWidths = () =>
		page.evaluate(() => ({
			page: document.documentElement.scrollWidth,
			body: document.body.getBoundingClientRect().width,
		}));
	const fullWidth = { page: viewportWidth, body: viewportWidth };
	expect(await measureWidths()).toEqual(fullWidth);

	const menu = page.getByRole("menu");
	await page.getByRole("button", { name: "Board actions" }).click();
	await expect(menu).toBeVisible();
	// The scroll lock, which is what squeezed the page.
	await expect(page.locator("body")).toHaveAttribute("data-scroll-locked");
	expect(await measureWidths()).toEqual(fullWidth);

	await menu.getByRole("menuitem", { name: "Add column" }).click();
	await expect(page.getByRole("dialog", { name: "Add column" })).toBeVisible();
	await expect(menu).toBeHidden();
	await expect(page.locator("body")).toHaveAttribute("data-scroll-locked");
	expect(await measureWidths()).toEqual(fullWidth);
});
