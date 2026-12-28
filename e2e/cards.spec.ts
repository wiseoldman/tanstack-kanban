import { expect, type Locator, type Page, test } from "@playwright/test";

import { LABEL_NAME_MAX_LENGTH } from "../src/features/labels/label-text";
import { signIn } from "./helpers/auth";
import { dialogLink } from "./helpers/card-link";
import { clickUntil } from "./helpers/click";
import { addColumn } from "./helpers/columns";
import { nextFrame, pickUpWithKeyboard } from "./helpers/drag";
import { waitForHydration } from "./helpers/hydration";

// Cards on the board view (#113): add them, drag them within and across
// Columns, and open one in the Card dialog (also from a `?card=` link) to
// edit it, move it to another Column or delete it. Each test signs in as its
// own new User.

/** Signs in as a new User, creates a Board with these Columns and opens it. */
async function openNewBoard(page: Page, columns: string[]) {
	await signIn(page);
	const dialog = page.getByRole("dialog", { name: "New board" });
	await clickUntil(page.getByRole("button", { name: "New" }), dialog);
	await dialog.getByLabel("Name").fill("Garden");
	await dialog.getByRole("button", { name: "Create" }).click();
	await page.getByRole("main").getByRole("link", { name: "Garden" }).click();
	await expect(page.getByRole("heading", { level: 1 })).toHaveText("Garden");

	for (const name of columns) await addColumn(page, name);
}

const column = (page: Page, name: string) =>
	page.getByRole("listitem", { name, exact: true });

/** The Card buttons in a Column, top to bottom. */
const cards = (page: Page, columnName: string) =>
	page
		.getByRole("list", { name: `Cards in ${columnName}`, exact: true })
		.getByRole("button");

/** Their titles, without the Card identifier under each (#224). */
const cardTitles = (page: Page, columnName: string) =>
	cards(page, columnName).locator('[data-slot="card-title"]');

/** Adds each Card from the Column's Add card, through the New card dialog. */
async function addCards(page: Page, columnName: string, titles: string[]) {
	const dialog = page.getByRole("dialog", { name: "New card" });
	for (const title of titles) {
		await clickUntil(
			column(page, columnName).getByRole("button", { name: "Add card" }),
			dialog,
		);
		const titleBox = dialog.getByRole("textbox", { name: "Title" });
		await titleBox.fill(title);
		await titleBox.press("Enter");
		await expect(dialog).toBeHidden();
		await expect(cardTitles(page, columnName).last()).toHaveText(title);
	}
}

test("creates a Card with a description, Labels and a due date in another Column, from the New card dialog", async ({
	page,
	hasTouch,
}) => {
	const press = (target: Locator) => (hasTouch ? target.tap() : target.click());
	await openNewBoard(page, ["To do", "Done"]);
	await addCards(page, "Done", ["Buy seeds"]);

	// One Label already on the Board, from the Labels dialog.
	const sheet = page.getByRole("dialog", { name: "Labels" });
	await clickUntil(
		page.getByRole("button", { name: "Board actions" }),
		page.getByRole("menu"),
	);
	await page.getByRole("menuitem", { name: "Labels" }).click();
	await sheet.getByRole("textbox", { name: "New label" }).fill("Weeds");
	await sheet.getByRole("button", { name: "Add", exact: true }).click();
	await expect(sheet.getByRole("listitem", { name: "Weeds" })).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(sheet).toBeHidden();

	const dialog = page.getByRole("dialog", { name: "New card" });
	await clickUntil(
		column(page, "To do").getByRole("button", { name: "Add card" }),
		dialog,
	);
	// It starts on the Column whose Add card was clicked.
	await expect(
		dialog.getByRole("button", { name: "Column: To do" }),
	).toBeVisible();
	await dialog.getByRole("textbox", { name: "Title" }).fill("Dig beds");
	await dialog
		.getByRole("textbox", { name: "Description" })
		.fill("Front and back.");

	// Pick the Board's Label, and create a second one from the picker.
	await press(dialog.getByRole("button", { name: "Labels" }));
	const picker = page.getByRole("dialog", { name: "Labels" });
	await press(picker.getByRole("checkbox", { name: "Weeds" }));
	await picker.getByRole("textbox", { name: "New label" }).fill("Slugs");
	await picker.getByRole("button", { name: "Add", exact: true }).click();
	await expect(picker.getByRole("checkbox", { name: "Slugs" })).toBeChecked();
	await page.keyboard.press("Escape");
	await expect(picker).toBeHidden();
	const labelsButton = dialog.getByRole("button", { name: "Labels" });
	await expect(labelsButton).toBeFocused();
	await expect(labelsButton).toHaveText("2 labels");
	await expect(labelsButton).toHaveAccessibleName("2 labels: Slugs, Weeds");
	// No chips beside it.
	await expect(dialog.getByText("Weeds")).toHaveCount(0);

	await press(dialog.getByRole("button", { name: "Add due date" }));
	const calendar = page.getByRole("dialog", { name: "Due date" });
	await press(calendar.getByRole("button", { name: /^Today/ }));
	await expect(calendar).toBeHidden();
	await press(dialog.getByRole("button", { name: "Column: To do" }));
	await press(page.getByRole("menuitemradio", { name: "Done" }));
	await expect(
		dialog.getByRole("button", { name: "Column: Done" }),
	).toBeVisible();
	await press(dialog.getByRole("button", { name: "Create card" }));
	await expect(dialog).toBeHidden();

	const created = cards(page, "Done").last();
	// At the bottom of Done, below the Card already there.
	await expect(cards(page, "Done")).toHaveCount(2);
	await expect(cardTitles(page, "Done").first()).toHaveText("Buy seeds");
	await expect(created).toContainText("Dig beds");
	await expect(created).toContainText("Weeds");
	await expect(created).toContainText("Slugs");
	await expect(created).toContainText("Due: ");
	await expect(cards(page, "To do")).toHaveCount(0);

	await created.click();
	const opened = page.getByRole("dialog", { name: "Dig beds" });
	await expect(opened.getByRole("textbox", { name: "Description" })).toHaveText(
		"Front and back.",
	);
});

/**
 * Waits until a dialog has opened: Radix hears Escape a moment after it shows.
 * A loading placeholder that goes away cancels its animation, which is as good
 * as finished.
 */
const settled = (dialog: Locator) =>
	dialog.evaluate((element) =>
		Promise.allSettled(
			element.getAnimations({ subtree: true }).map(({ finished }) => finished),
		),
	);

/** Opens the New card dialog, and waits until it has settled and loaded. */
async function openNewCard(page: Page, columnName: string) {
	const dialog = page.getByRole("dialog", { name: "New card" });
	await clickUntil(
		column(page, columnName).getByRole("button", { name: "Add card" }),
		dialog,
	);
	await expect(
		dialog.getByRole("textbox", { name: "Description" }),
	).toBeVisible();
	await settled(dialog);
	return dialog;
}

test("creates a Card with a description, a Label and a due date in another Column with the keyboard alone, Escape closing one thing at a time", {
	tag: "@desktop-only",
}, async ({ page }) => {
	await openNewBoard(page, ["To do", "Done"]);
	const dialog = await openNewCard(page, "To do");

	await expect(dialog.getByRole("textbox", { name: "Title" })).toBeFocused();
	await page.keyboard.type("Dig beds");
	await page.keyboard.press("Tab");
	await expect(
		dialog.getByRole("textbox", { name: "Description" }),
	).toBeFocused();
	await page.keyboard.type("/");
	await expect(page.getByRole("listbox", { name: "Formats" })).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(page.getByRole("listbox", { name: "Formats" })).toBeHidden();
	await page.keyboard.press("Backspace");
	await page.keyboard.type("Front and back.");

	await page.keyboard.press("Tab");
	const columnButton = dialog.getByRole("button", { name: /^Column: / });
	await expect(columnButton).toBeFocused();
	await expect(columnButton).not.toHaveCSS("box-shadow", "none");
	const list = page.getByRole("menu");
	await page.keyboard.press("Enter");
	await expect(list).toBeVisible();
	await settled(list);
	await page.keyboard.press("Escape");
	await expect(list).toBeHidden();
	await expect(columnButton).toBeFocused();
	await page.keyboard.press("Enter");
	await expect(
		list.getByRole("menuitemradio", { name: "To do" }),
	).toBeFocused();
	await page.keyboard.press("ArrowDown");
	// Radix moves the focus a moment later.
	await expect(list.getByRole("menuitemradio", { name: "Done" })).toBeFocused();
	await page.keyboard.press("Enter");
	await expect(list).toBeHidden();
	await expect(columnButton).toHaveAccessibleName("Column: Done");
	await expect(columnButton).toBeFocused();

	await page.keyboard.press("Tab");
	await page.keyboard.press("Enter");
	const labels = page.getByRole("dialog", { name: "Labels" });
	await expect(labels).toBeVisible();
	await settled(labels);
	await page.keyboard.press("Escape");
	await expect(labels).toBeHidden();
	await expect(dialog.getByRole("button", { name: "Labels" })).toBeFocused();
	await page.keyboard.press("Enter");
	const newLabel = labels.getByRole("textbox", { name: "New label" });
	await expect(newLabel).toBeVisible();
	await settled(labels);
	while (!(await newLabel.evaluate((el) => el === document.activeElement))) {
		await page.keyboard.press("Tab");
	}
	await page.keyboard.type("Weeds");
	await page.keyboard.press("Enter");
	await expect(labels.getByRole("checkbox", { name: "Weeds" })).toBeChecked();
	await page.keyboard.press("Escape");
	await expect(labels).toBeHidden();
	const labelsButton = dialog.getByRole("button", { name: "Labels: Weeds" });
	await expect(labelsButton).toBeFocused();
	await expect(labelsButton).toHaveText("Weeds");
	await expect(labelsButton).not.toHaveCSS("box-shadow", "none");

	await page.keyboard.press("Tab");
	await page.keyboard.press("Enter");
	const calendar = page.getByRole("dialog", { name: "Due date" });
	await expect(calendar.getByRole("button", { name: /^Today/ })).toBeFocused();
	await settled(calendar);
	await page.keyboard.press("Escape");
	await expect(calendar).toBeHidden();
	await expect(
		dialog.getByRole("button", { name: "Add due date" }),
	).toBeFocused();
	await page.keyboard.press("Enter");
	await expect(calendar.getByRole("button", { name: /^Today/ })).toBeFocused();
	await page.keyboard.press("Enter");
	await expect(calendar).toBeHidden();
	await expect(dialog.getByRole("button", { name: /^Due: / })).toBeFocused();

	await page.keyboard.press("Tab");
	await expect(
		dialog.getByRole("button", { name: "Create card" }),
	).toBeFocused();
	await page.keyboard.press("Enter");
	await expect(dialog).toBeHidden();
	await expect(cardTitles(page, "Done")).toHaveText(["Dig beds"]);
	const created = cards(page, "Done").first();
	await expect(created).toContainText("Weeds");
	await expect(created).toContainText("Due: ");
	await created.press("Enter");
	await expect(
		page
			.getByRole("dialog", { name: "Dig beds" })
			.getByRole("textbox", { name: "Description" }),
	).toHaveText("Front and back.");
});

/** No border, background, ring or outline. */
async function expectPlainText(box: Locator) {
	await expect(box).toHaveCSS("border-top-width", "0px");
	await expect(box).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
	await expect(box).not.toHaveCSS("box-shadow", /[1-9]\d*px/);
	await expect(box).toHaveCSS("outline-style", "none");
}

for (const loads of [true, false]) {
	test(`the New card dialog's title and description look like text, in light and dark${loads ? "" : ", when the editor can't load"}`, async ({
		page,
	}) => {
		if (!loads) await page.route("**/DescriptionEditor*", (r) => r.abort());
		await openNewBoard(page, ["To do"]);
		const dialog = await openNewCard(page, "To do");
		await expect(dialog.locator("textarea")).toHaveCount(loads ? 0 : 1);

		for (const colorScheme of ["light", "dark"] as const) {
			await page.emulateMedia({ colorScheme });
			for (const name of ["Title", "Description"]) {
				const box = dialog.getByRole("textbox", { name });
				await dialog.getByRole("button", { name: "Labels" }).focus();
				await expectPlainText(box);
				await box.hover();
				await expectPlainText(box);
				await box.focus();
				await page.keyboard.type("a");
				await expectPlainText(box);
			}
		}
	});
}

test("the New card dialog's row fits one line on desktop, and wraps at 320 px", async ({
	page,
	isMobile,
}) => {
	const long = "Waiting for the garden centre to call us";
	expect(long).toHaveLength(40);
	await openNewBoard(page, ["To do", long]);
	const dialog = await openNewCard(page, "To do");
	const controls = [
		dialog.getByRole("button", { name: /^Column: / }),
		dialog.getByRole("button", { name: "Labels" }),
		dialog.getByRole("button", { name: "Add due date" }),
	];
	const boxes = () =>
		Promise.all(
			controls.map(async (control) => {
				const box = await control.boundingBox();
				if (!box) throw new Error("not on screen");
				return box;
			}),
		);
	if (!isMobile) {
		const [first, ...rest] = await boxes();
		for (const box of rest) {
			expect(box.y).toBeCloseTo(first.y, 0);
			expect(box.height).toBeCloseTo(first.height, 0);
		}
	}

	await controls[0].click();
	await page.getByRole("menuitemradio", { name: long }).click();
	await controls[1].click();
	const picker = page.getByRole("dialog", { name: "Labels" });
	const add = async (name: string) => {
		await picker.getByRole("textbox", { name: "New label" }).fill(name);
		await picker.getByRole("button", { name: "Add", exact: true }).click();
		await expect(picker.getByRole("checkbox", { name })).toBeChecked();
	};
	const close = async () => {
		await page.keyboard.press("Escape");
		await expect(picker).toBeHidden();
	};
	const expectWrapsInside = async () => {
		const outer = await dialog.boundingBox();
		if (!outer) throw new Error("not on screen");
		expect(outer.x).toBeGreaterThanOrEqual(0);
		expect(outer.x + outer.width).toBeLessThanOrEqual(320);
		const [first, ...rest] = await boxes();
		for (const box of [first, ...rest]) {
			expect(box.x).toBeGreaterThanOrEqual(outer.x);
			expect(box.x + box.width).toBeLessThanOrEqual(outer.x + outer.width);
			expect(box.height).toBeCloseTo(first.height, 0);
		}
		expect(rest[rest.length - 1].y).toBeGreaterThan(first.y);
	};

	// The longest name allowed, in wide letters.
	await add("M".repeat(LABEL_NAME_MAX_LENGTH));
	await close();
	await page.setViewportSize({ width: 320, height: 640 });
	await expectWrapsInside();
	// Its text is wider than its box: it ends in "…".
	expect(
		await controls[1]
			.getByText(/^M+$/)
			.evaluate((el) => el.scrollWidth > el.clientWidth),
	).toBe(true);

	await controls[1].click();
	for (const name of ["Weeds", "Slugs", "Seeds", "Tools", "Compost"]) {
		await add(name);
	}
	await close();
	await expect(controls[1]).toHaveText("6 labels");
	await expectWrapsInside();
	await expect(
		dialog.getByRole("button", { name: "Create card" }),
	).toBeInViewport({ ratio: 1 });
});

test("Create card stays on screen with a long description on a short screen", async ({
	page,
}) => {
	await openNewBoard(page, ["To do"]);
	const dialog = await openNewCard(page, "To do");
	// About what a phone's keyboard leaves.
	await page.setViewportSize({ width: 390, height: 340 });

	const title = dialog.getByRole("textbox", { name: "Title" });
	await title.fill("Dig beds");
	const box = dialog.getByRole("textbox", { name: "Description" });
	await box.click();
	for (let line = 0; line < 12; line++) {
		await page.keyboard.type(`Bed ${line}`);
		await page.keyboard.press("Enter");
	}
	const create = dialog.getByRole("button", { name: "Create card" });
	await expect(create).toBeInViewport({ ratio: 1 });
	await expect(title).toBeInViewport({ ratio: 1 });
	// The / menu isn't cut off by what scrolls.
	await page.keyboard.type("/");
	const heading = page.getByRole("option", { name: "Heading 1" });
	await expect(heading).toBeInViewport({ ratio: 1 });
	await heading.click();
	await page.keyboard.type("Paths");

	const dueDate = dialog.getByRole("button", { name: "Add due date" });
	await dueDate.scrollIntoViewIfNeeded();
	await expect(dueDate).toBeInViewport({ ratio: 1 });
	await create.click();
	await expect(dialog).toBeHidden();
	await expect(cardTitles(page, "To do")).toHaveText(["Dig beds"]);
});

/**
 * Covers the page below this many pixels, as a phone's keyboard does.
 * Playwright has none: this shrinks only the visual viewport. Null takes the
 * keyboard away.
 */
const setKeyboard = (page: Page, visible: number | null) =>
	page.evaluate((height) => {
		const viewport = window.visualViewport;
		if (!viewport) throw new Error("no visual viewport");
		if (height === null) Reflect.deleteProperty(viewport, "height");
		else {
			Object.defineProperty(viewport, "height", {
				value: height,
				configurable: true,
			});
		}
		viewport.dispatchEvent(new Event("resize"));
	}, visible);

test("a phone's keyboard doesn't cover the New card dialog", async ({
	page,
}) => {
	await openNewBoard(page, ["To do"]);
	const dialog = await openNewCard(page, "To do");
	const create = dialog.getByRole("button", { name: "Create card" });
	const bottom = () =>
		create.evaluate((element) => element.getBoundingClientRect().bottom);
	const before = await bottom();

	await setKeyboard(page, 300);
	await expect.poll(bottom).toBeLessThan(300);
	const title = dialog.getByRole("textbox", { name: "Title" });
	expect((await title.boundingBox())?.y).toBeGreaterThan(0);

	await setKeyboard(page, null);
	await expect.poll(bottom).toBe(before);
});

/** Drags `from` with the mouse and drops it on the middle of `to`. */
async function drag(page: Page, from: Locator, to: Locator) {
	const a = await from.boundingBox();
	const b = await to.boundingBox();
	if (!a || !b) throw new Error("not on screen");
	await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
	await page.mouse.down();
	await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 20 });
	// Let the board settle on the place under the pointer before dropping.
	await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2 + 1, {
		steps: 2,
	});
	await page.mouse.up();
}

test("Add card sits at the bottom of a short Column, and right below the Cards of a long one", async ({
	page,
}) => {
	await openNewBoard(page, ["To do"]);
	const panel = column(page, "To do");
	const addCard = panel.getByRole("button", { name: "Add card" });

	/** Pixels between Add card's bottom and the panel's bottom edge. */
	async function gapBelowAddCard() {
		const [panelBox, buttonBox] = await Promise.all([
			panel.boundingBox(),
			addCard.boundingBox(),
		]);
		if (!panelBox || !buttonBox) throw new Error("not on screen");
		return panelBox.y + panelBox.height - (buttonBox.y + buttonBox.height);
	}

	// Empty: only the wrapper's padding and the border below Add card.
	expect(await gapBelowAddCard()).toBeLessThanOrEqual(10);

	// Taller than the minimum height (min-h-32, 128px): Add card follows the
	// last Card, with only the list's and the wrapper's padding between.
	await addCards(page, "To do", ["Dig beds", "Sow peas", "Water", "Weed"]);
	const [panelBox, lastCard, buttonBox] = await Promise.all([
		panel.boundingBox(),
		cards(page, "To do").last().boundingBox(),
		addCard.boundingBox(),
	]);
	if (!panelBox || !lastCard || !buttonBox) throw new Error("not on screen");
	expect(panelBox.height).toBeGreaterThan(128);
	expect(buttonBox.y - (lastCard.y + lastCard.height)).toBeLessThanOrEqual(16);
	expect(await gapBelowAddCard()).toBeLessThanOrEqual(10);
});

test("a Card opens on its heading-style title, unselected, which looks like text while it is edited too", async ({
	page,
	isMobile,
}) => {
	await openNewBoard(page, ["To do"]);
	await addCards(page, "To do", ["Dig beds"]);

	const dialog = page.getByRole("dialog", { name: "Dig beds" });
	await cards(page, "To do").first().click();
	await expect(dialog).toBeFocused();
	const title = dialog.getByRole("textbox", { name: "Title" });

	// A keypress on opening doesn't replace the title (#194).
	await page.keyboard.press("x");
	await expect(title).toHaveValue("Dig beds");

	// No visible border or ring, at rest, on hover (not on phones) or focused.
	const expectNoInputLook = async () => {
		await expect(title).toHaveCSS("border-top-color", "rgba(0, 0, 0, 0)");
		await expect(title).not.toHaveCSS("box-shadow", /[1-9]\d*px/);
		await expect(title).toHaveCSS("outline-style", "none");
	};
	// The click on the Card left the mouse where the title may be now.
	await page.mouse.move(0, 0);
	await expectNoInputLook();
	if (!isMobile) {
		await title.hover();
		await expectNoInputLook();
		// The hover fill says it can be edited, as on other names.
		await expect(title).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
	}
	await title.click();
	await expect(title).toBeFocused();
	await expectNoInputLook();
	await expect(title).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
	await expect(title).toHaveCSS("font-weight", "600");
});

/** Opens a Card, and waits until its dialog has settled and loaded. */
async function openCard(page: Page, title: string) {
	const dialog = page.getByRole("dialog", { name: title });
	await clickUntil(page.getByRole("button", { name: title }), dialog);
	await expect(
		dialog.getByRole("textbox", { name: "Description" }),
	).toBeVisible();
	await settled(dialog);
	return dialog;
}

/** Where it is, for something that must be on screen. */
async function boxOf(target: Locator) {
	const box = await target.boundingBox();
	if (!box) throw new Error("not on screen");
	return { ...box, right: box.x + box.width, bottom: box.y + box.height };
}

test("the Card dialog is wide, with its details beside the description, or under it when both don't fit", async ({
	page,
	isMobile,
}) => {
	await openNewBoard(page, ["To do"]);
	await addCards(page, "To do", ["Dig beds"]);
	const dialog = await openCard(page, "Dig beds");
	const description = dialog.getByRole("textbox", { name: "Description" });
	const column = dialog.getByRole("group", { name: "Column" });

	const beside = async () => {
		const [text, details] = [await boxOf(description), await boxOf(column)];
		expect(details.x).toBeGreaterThanOrEqual(text.right);
		expect(details.y).toBeLessThan(text.bottom);
	};
	const under = async () => {
		const [text, details] = [await boxOf(description), await boxOf(column)];
		expect(details.y).toBeGreaterThanOrEqual(text.bottom);
		expect(details.x).toBeLessThan(text.right);
	};
	if (isMobile) {
		await under();
		return;
	}
	// Twice the 512 px it was.
	expect((await boxOf(dialog)).width).toBe(1024);
	await beside();
	await page.setViewportSize({ width: 768, height: 720 });
	expect((await boxOf(dialog)).width).toBe(768 - 32);
	await beside();
	await page.setViewportSize({ width: 767, height: 720 });
	expect((await boxOf(dialog)).width).toBe(767 - 32);
	await under();
});

for (const size of [
	{ width: 1280, height: 480 },
	{ width: 320, height: 568 },
]) {
	test(`a Card with a long description and many Labels scrolls inside its dialog at ${size.width} × ${size.height}`, {
		tag: "@desktop-only",
	}, async ({ page }) => {
		await openNewBoard(page, ["To do"]);
		await addCards(page, "To do", ["Dig beds"]);
		const dialog = await openCard(page, "Dig beds");
		await dialog.getByRole("button", { name: "Add labels" }).click();
		const picker = page.getByRole("dialog", { name: "Labels" });
		const names = Array.from({ length: 14 }, (_, i) =>
			`Label ${i + 1} with a rather long name for it`.slice(0, 40),
		);
		for (const name of names) {
			await picker.getByRole("textbox", { name: "New label" }).fill(name);
			await picker.getByRole("button", { name: "Add", exact: true }).click();
			await expect(picker.getByRole("checkbox", { name })).toBeChecked();
		}
		await page.keyboard.press("Escape");
		await expect(picker).toBeHidden();

		await page.setViewportSize(size);
		const description = dialog.getByRole("textbox", { name: "Description" });
		await description.click();
		for (let line = 0; line < 30; line++) {
			await page.keyboard.type(`Bed ${line}`);
			await page.keyboard.press("Enter");
		}
		await page.keyboard.type("Last bed");

		const outer = await boxOf(dialog);
		expect(outer.x).toBeGreaterThanOrEqual(0);
		expect(outer.y).toBeGreaterThanOrEqual(0);
		expect(outer.right).toBeLessThanOrEqual(size.width);
		expect(outer.bottom).toBeLessThanOrEqual(size.height);

		// What is typed stays in view, and so do the ⋯ menu and the X.
		const always = [
			dialog.getByRole("button", { name: "Card actions" }),
			dialog.getByRole("button", { name: "Close" }),
		];
		await expect(dialog.getByText("Last bed")).toBeInViewport({ ratio: 1 });
		for (const button of always) {
			await expect(button).toBeInViewport({ ratio: 1 });
		}
		// Everything can be scrolled to, and nothing sticks out sideways.
		const chips = dialog.getByRole("group", { name: "Labels" });
		for (const target of [
			dialog.getByRole("textbox", { name: "Title" }),
			chips.getByText(names[0], { exact: true }),
			chips.getByText(names[13], { exact: true }),
			dialog.getByRole("button", { name: "Add due date" }),
			dialog.getByText("created the card"),
		]) {
			await target.scrollIntoViewIfNeeded();
			await expect(target).toBeInViewport({ ratio: 1 });
			const box = await boxOf(target);
			expect(box.x).toBeGreaterThanOrEqual(outer.x);
			expect(box.right).toBeLessThanOrEqual(outer.right);
			for (const button of always) {
				await expect(button).toBeInViewport({ ratio: 1 });
			}
		}
	});
}

test("a description follows the window's width without scrolling in a box of its own", async ({
	page,
}) => {
	await openNewBoard(page, ["To do"]);
	const newCard = await openNewCard(page, "To do");
	await newCard.getByRole("textbox", { name: "Title" }).fill("Dig beds");
	await newCard
		.getByRole("textbox", { name: "Description" })
		.fill("Front and back, before the frost. ".repeat(25));
	await newCard.getByRole("button", { name: "Create card" }).click();
	await expect(newCard).toBeHidden();
	const card = page.getByRole("button", { name: "Dig beds" });
	await card.click();
	await expect(page).toHaveURL(/\/cards\//);

	// From a link to it, so that the editor loads after the text shows.
	await page.goto(dialogLink(page));
	const dialog = page.getByRole("dialog", { name: "Dig beds" });
	const description = dialog.getByRole("textbox", { name: "Description" });
	await expect(description).toBeVisible();
	await page.setViewportSize({ width: 320, height: 568 });
	await expect
		.poll(() => description.evaluate((el) => el.scrollHeight - el.clientHeight))
		.toBe(0);
});

test("a phone's keyboard doesn't cover the Card dialog", async ({ page }) => {
	await openNewBoard(page, ["To do"]);
	await addCards(page, "To do", ["Dig beds"]);
	const dialog = await openCard(page, "Dig beds");
	const before = await boxOf(dialog);

	await setKeyboard(page, 300);
	await expect
		.poll(async () => (await boxOf(dialog)).bottom)
		.toBeLessThanOrEqual(300);
	expect((await boxOf(dialog)).y).toBeGreaterThanOrEqual(0);

	await setKeyboard(page, null);
	await expect.poll(() => boxOf(dialog)).toEqual(before);
});

test("the Card dialog works with the keyboard alone, Escape closing one thing at a time", {
	tag: "@desktop-only",
}, async ({ page, context }) => {
	await context.grantPermissions(["clipboard-read", "clipboard-write"]);
	await openNewBoard(page, ["To do", "Done"]);
	await addCards(page, "To do", ["Dig beds"]);
	const dialog = await openCard(page, "Dig beds");
	const menu = page.getByRole("menu");
	const button = (name: string | RegExp) =>
		dialog.getByRole("button", { name });
	/** Opens it with Enter, closes it with Escape: the Card stays open. */
	async function openAndEscape(from: Locator, opened: Locator) {
		await expect(from).toBeFocused();
		await page.keyboard.press("Enter");
		await expect(opened).toBeVisible();
		await settled(opened);
		await page.keyboard.press("Escape");
		await expect(opened).toBeHidden();
		await expect(dialog).toBeVisible();
		await expect(from).toBeFocused();
	}

	// The Card identifier, a link to the Card's page.
	await page.keyboard.press("Tab");
	await expect(dialog.getByRole("link")).toBeFocused();
	await page.keyboard.press("Tab");
	await expect(dialog.getByRole("textbox", { name: "Title" })).toBeFocused();
	await page.keyboard.press("Tab");
	const description = dialog.getByRole("textbox", { name: "Description" });
	await expect(description).toBeFocused();
	await page.keyboard.type("/");
	const formats = page.getByRole("listbox", { name: "Formats" });
	await expect(formats).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(formats).toBeHidden();
	await expect(description).toBeFocused();
	await page.keyboard.press("Backspace");

	await page.keyboard.press("Tab");
	await openAndEscape(button("Column: To do"), menu);
	await page.keyboard.press("Enter");
	await expect(
		menu.getByRole("menuitemradio", { name: "To do" }),
	).toBeFocused();
	await page.keyboard.press("ArrowDown");
	await expect(menu.getByRole("menuitemradio", { name: "Done" })).toBeFocused();
	await page.keyboard.press("Enter");
	await expect(button("Column: Done")).toBeFocused();

	await page.keyboard.press("Tab");
	await openAndEscape(
		button("Add labels"),
		page.getByRole("dialog", { name: "Labels" }),
	);
	await page.keyboard.press("Tab");
	await openAndEscape(
		button("Add due date"),
		page.getByRole("dialog", { name: "Due date" }),
	);

	// The comments and activity: one stop for the tabs, then the comment box.
	await page.keyboard.press("Tab");
	await expect(dialog.getByRole("tab", { name: "All" })).toBeFocused();
	await page.keyboard.press("Tab");
	await expect(
		dialog.getByRole("textbox", { name: "Write a comment" }),
	).toBeFocused();
	await page.keyboard.press("Tab");
	await expect(button("Comment")).toBeFocused();

	await page.keyboard.press("Tab");
	const actions = button("Card actions");
	await openAndEscape(actions, menu);
	await page.keyboard.press("Enter");
	await expect(
		menu.getByRole("menuitem", { name: "Open full page" }),
	).toBeFocused();
	await page.keyboard.press("ArrowDown");
	await expect(menu.getByRole("menuitem", { name: "Copy link" })).toBeFocused();
	await page.keyboard.press("Enter");
	await expect(page.getByText("Link copied")).toBeVisible();
	await expect(actions).toBeFocused();

	// Cancelling the delete goes back to the ⋯ button.
	await page.keyboard.press("Enter");
	await expect(
		menu.getByRole("menuitem", { name: "Open full page" }),
	).toBeFocused();
	await page.keyboard.press("ArrowDown");
	await expect(menu.getByRole("menuitem", { name: "Copy link" })).toBeFocused();
	await page.keyboard.press("ArrowDown");
	await expect(
		menu.getByRole("menuitem", { name: "Delete card" }),
	).toBeFocused();
	await page.keyboard.press("Enter");
	const confirm = page.getByRole("alertdialog", { name: "Delete this card?" });
	await expect(confirm.getByRole("button", { name: "Cancel" })).toBeFocused();
	await page.keyboard.press("Enter");
	await expect(confirm).toBeHidden();
	await expect(actions).toBeFocused();
	await page.keyboard.press("Tab");
	await expect(button("Close")).toBeFocused();
});

test.describe("on a desktop", () => {
	test.skip(({ isMobile }) => isMobile, "desktop layout");

	test("adds Cards to the bottom of a Column, and they stay after a reload", async ({
		page,
	}) => {
		await openNewBoard(page, ["To do", "Done"]);

		await addCards(page, "To do", ["Dig beds", "Sow peas"]);
		await addCards(page, "Done", ["Buy seeds"]);

		await page.reload();
		await expect(cardTitles(page, "To do")).toHaveText([
			"Dig beds",
			"Sow peas",
		]);
		await expect(cardTitles(page, "Done")).toHaveText(["Buy seeds"]);
	});

	test("drags Cards within a Column and into another, and the order stays after a reload", async ({
		page,
	}) => {
		await openNewBoard(page, ["To do", "Doing", "Done"]);
		await addCards(page, "To do", ["A", "B", "C"]);
		await addCards(page, "Done", ["X"]);

		// Within the Column: C to the top.
		await drag(
			page,
			cards(page, "To do").filter({ hasText: /^C/ }),
			cards(page, "To do").filter({ hasText: /^A/ }),
		);
		await expect(cardTitles(page, "To do")).toHaveText(["C", "A", "B"]);

		// Into another Column with Cards: A onto X.
		await drag(
			page,
			cards(page, "To do").filter({ hasText: /^A/ }),
			cards(page, "Done").filter({ hasText: /^X/ }),
		);
		await expect(cardTitles(page, "To do")).toHaveText(["C", "B"]);
		await expect(cardTitles(page, "Done")).toHaveText(["A", "X"]);

		// Into an empty Column.
		await drag(
			page,
			cards(page, "To do").filter({ hasText: /^B/ }),
			column(page, "Doing"),
		);
		await expect(cardTitles(page, "Doing")).toHaveText(["B"]);

		const after = {
			todo: await cardTitles(page, "To do").allTextContents(),
			done: await cardTitles(page, "Done").allTextContents(),
		};
		await page.reload();
		await expect(cardTitles(page, "To do")).toHaveText(after.todo);
		await expect(cardTitles(page, "Doing")).toHaveText(["B"]);
		await expect(cardTitles(page, "Done")).toHaveText(after.done);
	});

	test("moves Cards with the keyboard, within a Column and into the next", async ({
		page,
	}) => {
		await openNewBoard(page, ["To do", "Done"]);
		await addCards(page, "To do", ["A", "B", "C"]);
		await addCards(page, "Done", ["X"]);

		const announced = (text: string) =>
			expect(page.getByText(text, { exact: true })).toBeAttached();
		await cards(page, "To do").filter({ hasText: /^A/ }).focus();
		await pickUpWithKeyboard(
			page,
			"Card A is over position 1 of 3 in column To do.",
		);
		await page.keyboard.press("ArrowDown");
		await announced("Card A is over position 2 of 3 in column To do.");
		await page.keyboard.press("Space");

		await expect(cardTitles(page, "To do")).toHaveText(["B", "A", "C"]);

		// C, at the bottom of To do, rightwards into Done.
		await cards(page, "To do").filter({ hasText: /^C/ }).focus();
		await pickUpWithKeyboard(
			page,
			"Card C is over position 3 of 3 in column To do.",
		);
		await page.keyboard.press("ArrowRight");
		await expect(
			page.getByText(/^Card C is over .*column Done\.$/),
		).toBeAttached();
		await nextFrame(page);
		await page.keyboard.press("Space");

		await expect(cardTitles(page, "To do")).toHaveText(["B", "A"]);
		await expect(cards(page, "Done")).toContainText(["C"]);
		const done = await cardTitles(page, "Done").allTextContents();
		await page.waitForLoadState("networkidle");
		await page.reload();
		await expect(cardTitles(page, "To do")).toHaveText(["B", "A"]);
		await expect(cardTitles(page, "Done")).toHaveText(done);
	});

	test("opens a Card from its link, edits it, moves it and deletes it", async ({
		page,
	}) => {
		await openNewBoard(page, ["To do", "Done"]);
		await addCards(page, "To do", ["Dig beds", "Sow peas"]);
		await addCards(page, "Done", ["Buy seeds"]);

		// Clicking a Card opens it, and shows its page's address.
		const dialog = page.getByRole("dialog");
		await cards(page, "To do").filter({ hasText: "Dig beds" }).click();
		await expect(dialog).toBeVisible();
		await expect(page).toHaveURL(/\/cards\/[A-Z0-9]{2,5}-1$/);
		const link = dialogLink(page);

		// Edit the title and the description.
		await dialog.getByRole("textbox", { name: "Title" }).fill("Dig two beds");
		await dialog.getByRole("textbox", { name: "Title" }).press("Enter");
		await dialog
			.getByRole("textbox", { name: "Description" })
			.fill("Front and back. Use the fork.");
		await dialog.getByRole("textbox", { name: "Title" }).focus();
		// The dialog is named after its Card: the saved title renames it.
		await expect(
			page.getByRole("dialog", { name: "Dig two beds" }),
		).toBeVisible();

		// Close it, then open the link afresh: the same Card, as saved.
		await dialog.getByRole("button", { name: "Close" }).click();
		await expect(dialog).toBeHidden();
		await expect(page).not.toHaveURL(/card/);
		await page.goto(link);
		await expect(dialog).toBeVisible();
		await expect(dialog.getByRole("textbox", { name: "Title" })).toHaveValue(
			"Dig two beds",
		);
		await expect(
			dialog.getByRole("textbox", { name: "Description" }),
		).toHaveText("Front and back. Use the fork.");

		// Move to the bottom of Done.
		await dialog.getByRole("button", { name: /^Column: / }).click();
		const moved = saved(page);
		await page.getByRole("menuitemradio", { name: "Done" }).click();
		await moved;
		await expect(
			dialog.getByRole("button", { name: "Column: Done" }),
		).toBeVisible();
		await dialog.getByRole("button", { name: "Close" }).click();
		await expect(cardTitles(page, "Done")).toHaveText([
			"Buy seeds",
			"Dig two beds",
		]);
		await expect(cardTitles(page, "To do")).toHaveText(["Sow peas"]);

		// Delete, after confirming.
		await page.goto(link);
		await dialog.getByRole("button", { name: "Card actions" }).click();
		await page.getByRole("menuitem", { name: "Delete card" }).click();
		await page
			.getByRole("alertdialog", { name: "Delete this card?" })
			.getByRole("button", { name: "Delete" })
			.click();
		await expect(dialog).toBeHidden();
		await expect(cardTitles(page, "Done")).toHaveText(["Buy seeds"]);

		// The deleted Card's link now opens nothing.
		await page.goto(link);
		await expect(cardTitles(page, "Done")).toHaveText(["Buy seeds"]);
		await expect(dialog).toBeHidden();
	});

	test("ignores a link to a Card that isn't on the Board", async ({ page }) => {
		await openNewBoard(page, ["To do"]);
		await addCards(page, "To do", ["Dig beds"]);

		await page.goto(`${page.url()}?card=00000000-0000-4000-8000-00000000abcd`);
		await expect(cardTitles(page, "To do")).toHaveText(["Dig beds"]);
		await expect(page.getByRole("dialog")).toBeHidden();
	});

	test("a failed move rolls back and says so", async ({ page }) => {
		await openNewBoard(page, ["To do"]);
		await addCards(page, "To do", ["A", "B"]);

		await page.route("**/_serverFn/**", (route) =>
			route.request().method() === "POST"
				? route.fulfill({ status: 500, body: "down" })
				: route.continue(),
		);
		await drag(
			page,
			cards(page, "To do").filter({ hasText: /^B/ }),
			cards(page, "To do").filter({ hasText: /^A/ }),
		);

		await expect(
			page.getByText("Couldn't move the card, so it's back where it was."),
		).toBeVisible();
		await expect(cardTitles(page, "To do")).toHaveText(["A", "B"]);
	});
});

test.describe("on a phone", () => {
	test.skip(({ isMobile }) => !isMobile, "phone layout");

	test("adds a Card, opens it, edits it and moves it to another Column", async ({
		page,
	}) => {
		await openNewBoard(page, ["To do", "Done"]);
		await addCards(page, "To do", ["Dig beds"]);

		const dialog = page.getByRole("dialog");
		await cards(page, "To do").first().tap();
		await expect(dialog).toBeVisible();
		await expect(page).toHaveURL(/\/cards\//);

		await dialog.getByRole("textbox", { name: "Title" }).fill("Dig deep");
		await dialog.getByRole("textbox", { name: "Title" }).press("Enter");
		await expect(page.getByRole("dialog", { name: "Dig deep" })).toBeVisible();

		await dialog.getByRole("button", { name: /^Column: / }).tap();
		const moved = saved(page);
		await page.getByRole("menuitemradio", { name: "Done" }).tap();
		await moved;
		await expect(
			dialog.getByRole("button", { name: "Column: Done" }),
		).toBeVisible();

		await page.goto(dialogLink(page));
		await waitForHydration(page);
		await expect(dialog).toBeVisible();
		await expect(
			dialog.getByRole("button", { name: "Column: Done" }),
		).toBeVisible();
		await dialog.getByRole("button", { name: "Close" }).tap();
		await expect(cardTitles(page, "Done")).toHaveText(["Dig deep"]);
		await expect(cards(page, "To do")).toHaveCount(0);

		await cards(page, "Done").first().tap();
		await dialog.getByRole("button", { name: "Card actions" }).tap();
		await page.getByRole("menuitem", { name: "Delete card" }).tap();
		await page
			.getByRole("alertdialog", { name: "Delete this card?" })
			.getByRole("button", { name: "Delete" })
			.tap();
		await expect(dialog).toBeHidden();
		await expect(cards(page, "Done")).toHaveCount(0);
	});
});

/**
 * Resolves when the next save answers: an optimistic move shows before its
 * save is done, so leaving the page at once could cut it off.
 */
function saved(page: Page) {
	return page.waitForResponse(
		(response) =>
			response.url().includes("/_serverFn/") &&
			response.request().method() === "POST",
	);
}

// Card hover (#186): one clear grey step from the Card, not the strong blue
// accent. `--card-hover` as Chromium computes it.
const CARD_HOVER = {
	light: "oklch(0.955 0.004 265)",
	dark: "oklch(0.3 0.015 265)",
} as const;

for (const scheme of ["light", "dark"] as const) {
	test(`a hovered Card turns a clear grey, in ${scheme}`, async ({
		page,
		isMobile,
	}) => {
		test.skip(isMobile, "phones have no hover");
		await page.emulateMedia({ colorScheme: scheme });
		await openNewBoard(page, ["To do"]);
		await addCards(page, "To do", ["Buy seeds"]);

		const card = cards(page, "To do").first();
		const background = () =>
			card.evaluate((el) => getComputedStyle(el).backgroundColor);
		const resting = await background();
		await card.hover();
		await expect.poll(background).toBe(CARD_HOVER[scheme]);
		expect(resting).not.toBe(CARD_HOVER[scheme]);
	});
}

test("a dragged Card lifts off the board, lights up the Column it would land in, and settles into its slot", async ({
	page,
	isMobile,
}) => {
	test.skip(isMobile, "a Card moves across Columns on wider screens only");
	await openNewBoard(page, ["To do", "Done"]);
	await addCards(page, "To do", ["Buy seeds"]);
	await addCards(page, "Done", ["Dig beds"]);

	const from = await cards(page, "To do").first().boundingBox();
	const to = await cards(page, "Done").first().boundingBox();
	if (!from || !to) throw new Error("not on screen");
	await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
	await page.mouse.down();
	await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, {
		steps: 20,
	});

	// Lifted under the pointer, over the Column it would land in, while its
	// slot waits there.
	const lifted = page.locator(".card-lifted");
	await expect(lifted.locator('[data-slot="card-title"]')).toHaveText(
		"Buy seeds",
	);
	await expect(lifted).toHaveCSS("scale", "1.04");
	await expect(column(page, "Done")).toHaveAttribute("data-landing", "true");
	await expect(column(page, "To do")).not.toHaveAttribute("data-landing");

	await page.mouse.up();
	await expect(lifted).toHaveCount(0);
	await expect(column(page, "Done")).not.toHaveAttribute("data-landing");
	await expect(cards(page, "Done")).toHaveCount(2);
	await expect(
		cards(page, "Done").filter({ hasText: "Buy seeds" }),
	).toHaveCount(1);
});
