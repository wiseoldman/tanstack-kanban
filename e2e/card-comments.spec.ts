import { expect, type Locator, type Page, test } from "@playwright/test";

import { newEmail, signIn } from "./helpers/auth";
import { clickUntil } from "./helpers/click";
import { addColumn } from "./helpers/columns";
import { complaints } from "./helpers/complaints";
import { waitForHydration } from "./helpers/hydration";
import { serverFnCalls } from "./helpers/server-calls";

// Comments on a Card (#321, #322), in its dialog and on its page: posting one,
// the three tabs, a comment that isn't posted yet, and editing and deleting;
// and that a Card opens on the tab picked last (#329).
// Runs at both viewports; each test signs in as its own new User.

/** Signs in and makes a Board (key GAR) with "Dig beds" and "Sow peas". */
async function makeBoard(page: Page, email = newEmail()): Promise<string> {
	await signIn(page, { email });
	const newBoard = page.getByRole("dialog", { name: "New board" });
	await clickUntil(page.getByRole("button", { name: "New" }), newBoard);
	await newBoard.getByLabel("Name").fill("Garden");
	await newBoard.getByRole("button", { name: "Create" }).click();
	await page.getByRole("main").getByRole("link", { name: "Garden" }).click();
	await addColumn(page, "To do");
	const newCard = page.getByRole("dialog", { name: "New card" });
	for (const title of ["Dig beds", "Sow peas"]) {
		await clickUntil(page.getByRole("button", { name: "Add card" }), newCard);
		await newCard.getByRole("textbox", { name: "Title" }).fill(title);
		await newCard.getByRole("button", { name: "Create card" }).click();
		await expect(newCard).toBeHidden();
	}
	return page.url();
}

const cardDialog = (page: Page) => page.getByRole("dialog").first();
async function openCard(page: Page, title = "Dig beds") {
	await clickUntil(
		page.getByRole("button", { name: title }),
		page.getByRole("dialog", { name: title }),
	);
}
const section = (page: Page) =>
	page.getByRole("region", { name: "Comments and activity" });
const lines = (page: Page) => section(page).locator("ol > li[tabindex]");
const tab = (page: Page, name: string) =>
	section(page).getByRole("tab", { name, exact: true });
const box = (page: Page) =>
	section(page).getByRole("textbox", { name: "Write a comment" });
const button = (page: Page) =>
	section(page).getByRole("button", { name: "Comment", exact: true });
const closeButton = (page: Page) => page.getByRole("button", { name: "Close" });

/** Types in the box, once its editor is there. */
async function write(page: Page, text: string) {
	await box(page).click();
	await page.keyboard.type(text);
}

const historyLength = (page: Page) => page.evaluate(() => history.length);
/** The names of the selected tabs in a page's HTML, before any script runs. */
const selectedIn = (page: Page, html: string) =>
	page.evaluate((markup) => {
		const sent = new DOMParser().parseFromString(markup, "text/html");
		return [
			...sent.querySelectorAll(
				'[aria-label="Comments and activity"] [role="tab"][aria-selected="true"]',
			),
		].map((each) => each.textContent);
	}, html);

async function useComments(page: Page) {
	await expect(tab(page, "All")).toHaveAttribute("aria-selected", "true");
	await expect(lines(page)).toHaveCount(1);
	await expect(button(page)).toHaveAttribute("aria-disabled", "true");

	await write(page, "Use the **fork**, see https://example.com/fork ");
	await button(page).click();
	await expect(lines(page)).toHaveCount(2);
	const newest = lines(page).first();
	await expect(newest).toContainText(/just now/);
	await expect(newest).toContainText("Use the fork, see");
	await expect(newest.getByText("fork", { exact: true })).toHaveJSProperty(
		"tagName",
		"STRONG",
	);
	await expect(newest.getByRole("link")).toHaveAttribute("target", "_blank");
	await expect(box(page)).toHaveText("");

	await write(page, "Second");
	await page.keyboard.press("ControlOrMeta+Enter");
	await expect(lines(page)).toHaveCount(3);
	await expect(lines(page).first()).toContainText("Second");
	await expect(box(page)).toBeFocused();

	// Switching keeps what is in the box.
	await write(page, "Third");
	await tab(page, "Activity").click();
	await expect(lines(page)).toHaveCount(1);
	await expect(lines(page)).toContainText("created the card");
	await expect(button(page)).toBeHidden();
	await page.keyboard.press("ArrowRight");
	await expect(tab(page, "Comments")).toBeFocused();
	await expect(lines(page)).toHaveCount(2);
	await expect(lines(page).last()).toContainText("Use the fork");
	await expect(box(page)).toHaveText("Third");
	expect(await section(page).locator("ol [contenteditable]").count()).toBe(0);
}

test("posts comments in the Card dialog, and shows them by tab", async ({
	page,
}) => {
	await makeBoard(page);
	await openCard(page);
	await useComments(page);
});

test("posts comments on the Card's page, and keeps them after a reload", async ({
	page,
}) => {
	const board = await makeBoard(page);
	const seen = complaints(page);
	await page.goto(`${board}/cards/GAR-1`);
	await waitForHydration(page);
	await useComments(page);
	await box(page).fill("");

	await page.reload();
	await waitForHydration(page);
	// Still on Comments, picked before.
	await expect(lines(page)).toHaveCount(2);
	await tab(page, "All").click();
	await expect(lines(page)).toHaveCount(3);
	expect(seen).toEqual([]);
});

const expectSelected = (page: Page, name: string) =>
	expect(tab(page, name)).toHaveAttribute("aria-selected", "true");

test("opens every Card on the tab picked last, also after a reload", async ({
	page,
}) => {
	const board = await makeBoard(page);
	const seen = complaints(page);
	await openCard(page);
	const before = { url: page.url(), steps: await historyLength(page) };
	await tab(page, "Comments").click();
	await expectSelected(page, "Comments");
	expect({ url: page.url(), steps: await historyLength(page) }).toEqual(before);

	// Another Card, in the dialog and on its page.
	await closeButton(page).click();
	await expect(page.getByRole("dialog")).toBeHidden();
	await openCard(page, "Sow peas");
	await expectSelected(page, "Comments");
	await cardDialog(page).getByRole("link", { name: "GAR-2" }).click();
	await expect(page.getByRole("dialog")).toBeHidden();
	await expectSelected(page, "Comments");

	const calls = serverFnCalls(page);
	for (const name of ["Comments", "Activity", "All"]) {
		await tab(page, name).click();
		await expectSelected(page, name);
		// The server's HTML has it selected, so nothing jumps on load.
		const html = await (await page.request.get(`${board}/cards/GAR-1`)).text();
		expect(await selectedIn(page, html)).toEqual([name]);

		// Only its own list is loaded.
		const from = calls.length;
		await page.goto(`${board}/cards/GAR-1`);
		await waitForHydration(page);
		await expectSelected(page, name);
		await expect(
			section(page).getByText(
				name === "Comments" ? "No comments yet" : "created the card",
			),
		).toBeVisible();
		const lists = calls
			.slice(from)
			.map((url) => decodeURIComponent(url))
			.filter((url) => url.includes("cardId"));
		expect(lists).toHaveLength(1);
		expect(lists[0]).toContain(`"${name.toLowerCase()}"`);
	}
	expect(seen).toEqual([]);

	// Kept for a year, not only until the browser closes.
	const cookie = (await page.context().cookies()).find(
		({ name }) => name === "activity_tab",
	);
	const days = ((cookie?.expires ?? 0) - Date.now() / 1000) / 60 / 60 / 24;
	expect(days).toBeGreaterThan(360);
});

test("opens on All when the saved tab is unknown", async ({ page }) => {
	const board = await makeBoard(page);
	await page
		.context()
		.addCookies([{ name: "activity_tab", value: "history", url: board }]);
	await page.goto(`${board}/cards/GAR-1`);
	await waitForHydration(page);
	await expectSelected(page, "All");
	await expect(lines(page)).toHaveCount(1);
});

test("has an unposted comment on All and Comments when the Card opens on Activity", {
	tag: "@desktop-only",
}, async ({ page }) => {
	await makeBoard(page);
	await openCard(page);
	await write(page, "On digging");
	await tab(page, "Activity").click();
	await closeButton(page).click();
	await expect(page.getByRole("dialog")).toBeHidden();

	await openCard(page);
	await expectSelected(page, "Activity");
	await expect(box(page)).toBeHidden();
	for (const name of ["Comments", "All"]) {
		await tab(page, name).click();
		await expect(box(page)).toHaveText("On digging");
	}
});

test("says so when there are no comments", async ({ page }) => {
	await makeBoard(page);
	await openCard(page);
	await tab(page, "Comments").click();
	await expect(section(page).getByText("No comments yet")).toBeVisible();
});

test("has an unposted comment again however the Card was closed, for each Card", {
	tag: "@desktop-only",
}, async ({ page }) => {
	const board = await makeBoard(page);
	await openCard(page);
	await write(page, "On digging");
	const closings: Array<() => Promise<unknown>> = [
		() => closeButton(page).click(),
		() => page.keyboard.press("Escape"),
		() => page.goBack(),
	];
	for (const close of closings) {
		await expect(box(page)).toHaveText("On digging");
		await box(page).click();
		await close();
		await expect(page.getByRole("dialog")).toBeHidden();
		await openCard(page, "Sow peas");
		await expect(box(page)).toHaveText("");
		await closeButton(page).click();
		await expect(page.getByRole("dialog")).toBeHidden();
		await openCard(page);
	}

	// By the link to the Card's page, and from there back to the Board.
	await cardDialog(page).getByRole("link", { name: "GAR-1" }).click();
	await expect(page.getByRole("dialog")).toBeHidden();
	await expect(box(page)).toHaveText("On digging");
	await page.getByRole("main").getByRole("link", { name: "Garden" }).click();
	await expect(page).toHaveURL(board);
	await openCard(page);
	await expect(box(page)).toHaveText("On digging");
});

test("signing out forgets an unposted comment", async ({ page, isMobile }) => {
	const email = newEmail();
	const board = await makeBoard(page, email);
	await openCard(page);
	await write(page, "On digging");
	await closeButton(page).click();
	await expect(page.getByRole("dialog")).toBeHidden();
	// On a phone the User menu is in the sidebar, which starts closed.
	if (isMobile) await page.getByRole("button", { name: "Open menu" }).click();
	const menu = page.getByRole("button", { name: /^User menu for/ });
	await menu.click();
	await page.getByRole("menuitem", { name: "Sign out" }).click();
	await expect(page).toHaveURL(/sign-in/);

	await signIn(page, { email });
	await page.goto(board);
	await waitForHydration(page);
	await openCard(page);
	await expect(box(page)).toHaveText("");
});

test("closing the tab on the Card's page asks first", {
	tag: "@desktop-only",
}, async ({ page }) => {
	const board = await makeBoard(page);
	await page.goto(`${board}/cards/GAR-1`);
	await waitForHydration(page);
	await write(page, "On digging");
	// Also when the box isn't on screen.
	await tab(page, "Activity").click();

	const asked = page.waitForEvent("dialog");
	// Refused below, so it never finishes: not awaited.
	void page.reload().catch(() => null);
	const question = await asked;
	expect(question.type()).toBe("beforeunload");
	await question.dismiss();

	await tab(page, "All").click();
	await expect(box(page)).toHaveText("On digging");
	await button(page).click();
	await expect(lines(page)).toHaveCount(2);
	// Posted, so nothing is lost now.
	await page.reload();
	await waitForHydration(page);
	await expect(lines(page)).toHaveCount(2);
});

test("keeps the text when it can't be posted", async ({ page }) => {
	await makeBoard(page);
	await openCard(page);
	await write(page, "On digging");
	await page.route("**/_serverFn/**", (route) =>
		route.request().method() === "POST" ? route.abort() : route.continue(),
	);
	await button(page).click();

	await expect(
		page.getByText("Couldn't post the comment. Try again."),
	).toBeVisible();
	await expect(box(page)).toHaveText("On digging");
	await page.unroute("**/_serverFn/**");
	await button(page).click();
	await expect(lines(page)).toHaveCount(2);
});

/** Fails unless all of it is on the screen, and nothing covers it. */
async function expectOnScreen(page: Page, place: Locator) {
	await expect(place).toBeInViewport({ ratio: 1 });
	const at = await place.boundingBox();
	const screen = page.viewportSize();
	if (!at || !screen) throw new Error("nothing to compare");
	expect(at.x).toBeGreaterThanOrEqual(0);
	expect(at.x + at.width).toBeLessThanOrEqual(screen.width);
}

for (const place of ["dialog", "page"]) {
	test(`the / menu fits on the screen on a Card's ${place}, and Escape closes only it`, async ({
		page,
	}) => {
		const board = await makeBoard(page);
		if (place === "page") await page.goto(`${board}/cards/GAR-1`);
		await waitForHydration(page);
		if (place === "dialog") await openCard(page);
		const width = page.viewportSize()?.width ?? 412;
		const menu = section(page).getByRole("listbox", { name: "Formats" });
		await page.setViewportSize({ width, height: 720 });
		await box(page).click();
		for (const height of [720, 420]) {
			// The low one is as high as a phone's keyboard leaves it, which opens
			// with the box in use: it and its button scroll above it.
			await page.setViewportSize({ width, height });
			await expectOnScreen(page, box(page));
			await expectOnScreen(page, button(page));
			await page.keyboard.type("/");
			await expectOnScreen(page, menu.locator(".."));

			await page.keyboard.press("Escape");
			await expect(menu).toBeHidden();
			await expect(box(page)).toHaveText("/");
			await expect(box(page)).toBeFocused();
			await page.keyboard.press("Backspace");
		}
		// Low as it is, the button can still be reached.
		await write(page, "One");
		for (let line = 0; line < 12; line++) await page.keyboard.press("Enter");
		await page.keyboard.type("Two");
		await button(page).scrollIntoViewIfNeeded();
		await expectOnScreen(page, button(page));
		await button(page).click();
		await expect(lines(page)).toHaveCount(2);
	});
}

test("doesn't scroll sideways at 320 px, with long words and code", async ({
	page,
}) => {
	const board = await makeBoard(page);
	const long = "x".repeat(300);
	await page.setViewportSize({ width: 320, height: 700 });
	const sideways = (place: Locator) =>
		place.evaluate((root) =>
			Math.max(
				...[root, ...root.querySelectorAll("*")]
					.filter(
						(el) =>
							/auto|scroll/.test(getComputedStyle(el).overflowY) || el === root,
					)
					.map((el) => el.scrollWidth - el.clientWidth),
			),
		);
	await openCard(page);
	await write(page, `${long} \`${long}\` https://example.com/${long} `);
	expect(await sideways(cardDialog(page))).toBe(0);
	await button(page).click();
	await expect(lines(page)).toHaveCount(2);
	expect(await sideways(cardDialog(page))).toBe(0);

	await page.goto(`${board}/cards/GAR-1`);
	await waitForHydration(page);
	await expect(lines(page)).toHaveCount(2);
	expect(await sideways(page.locator("html"))).toBe(0);
});

const actions = (page: Page, line = 0) =>
	lines(page).nth(line).getByRole("button", { name: "Comment actions" });
const editBox = (page: Page) =>
	section(page).getByRole("textbox", { name: "Edit comment" });
const save = (page: Page) =>
	section(page).getByRole("button", { name: "Save" });

async function post(page: Page, text: string) {
	const before = await lines(page).count();
	await write(page, text);
	await button(page).click();
	await expect(lines(page)).toHaveCount(before + 1);
}
async function pick(page: Page, name: "Edit" | "Delete", line = 0) {
	await actions(page, line).click();
	await page.getByRole("menuitem", { name }).click();
}
/** Picks Edit, and types after the text. */
async function change(page: Page, text: string, line = 0) {
	await pick(page, "Edit", line);
	await expect(editBox(page)).toBeFocused();
	await expect(save(page)).toBeInViewport({ ratio: 1 });
	await page.keyboard.type(text);
}
const failPosts = (page: Page) =>
	page.route("**/_serverFn/**", (route) =>
		route.request().method() === "POST" ? route.abort() : route.continue(),
	);

for (const place of ["dialog", "page"]) {
	test(`edits and deletes comments on a Card's ${place}`, async ({ page }) => {
		const board = await makeBoard(page);
		if (place === "page") await page.goto(`${board}/cards/GAR-1`);
		await waitForHydration(page);
		if (place === "dialog") await openCard(page);
		await expect(lines(page)).toHaveCount(1);
		await post(page, "Use the fork");
		await post(page, "Second");

		await change(page, " **now**", 1);
		await save(page).click();
		await expect(editBox(page)).toBeHidden();
		await expect(actions(page, 1)).toBeFocused();
		await expect(lines(page).nth(1)).toContainText("Use the fork now");
		await expect(lines(page).nth(1)).toContainText("edited");
		await expect(lines(page).first()).toContainText("Second");
		await expect(lines(page).first()).not.toContainText("edited");

		// Without a change, nothing is saved.
		await pick(page, "Edit");
		await expect(editBox(page)).toBeFocused();
		await page.keyboard.press("ControlOrMeta+Enter");
		await expect(editBox(page)).toBeHidden();
		await expect(actions(page)).toBeFocused();
		await expect(lines(page).first()).not.toContainText("edited");

		await pick(page, "Delete", 1);
		const question = page.getByRole("alertdialog", {
			name: "Delete this comment?",
		});
		await question.getByRole("button", { name: "Cancel" }).click();
		await expect(actions(page, 1)).toBeFocused();
		await pick(page, "Delete", 1);
		await question.getByRole("button", { name: "Delete" }).click();
		await expect(lines(page)).toHaveCount(2);
		await expect(section(page).locator("ol")).toBeFocused();

		await tab(page, "Activity").click();
		await expect(lines(page)).toHaveCount(1);
		await tab(page, "All").click();
		await page.goto(`${board}/cards/GAR-1`);
		await waitForHydration(page);
		await expect(lines(page)).toHaveCount(2);
		await expect(lines(page).first()).toContainText("Second");
	});
}

test("edits and deletes with the keyboard alone, where Escape closes one thing at a time", {
	tag: "@desktop-only",
}, async ({ page }) => {
	await makeBoard(page);
	await openCard(page);
	await post(page, "One");
	const menu = page.getByRole("menu");
	await actions(page).focus();
	await page.keyboard.press("Enter");
	await expect(menu).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(menu).toBeHidden();
	await expect(actions(page)).toBeFocused();

	await page.keyboard.press("Enter");
	await expect(page.getByRole("menuitem", { name: "Edit" })).toBeFocused();
	await page.keyboard.press("Enter");
	await expect(editBox(page)).toBeFocused();
	await page.keyboard.press("Enter");
	await page.keyboard.type("/");
	const formats = section(page).getByRole("listbox", { name: "Formats" });
	await expect(formats).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(formats).toBeHidden();
	await expect(editBox(page)).toBeFocused();
	await page.keyboard.press("Escape");
	await expect(editBox(page)).toBeHidden();
	await expect(actions(page)).toBeFocused();
	await expect(cardDialog(page)).toBeVisible();
	await expect(lines(page).first()).not.toContainText("/");

	await page.keyboard.press("Enter");
	await expect(page.getByRole("menuitem", { name: "Edit" })).toBeFocused();
	await page.keyboard.press("ArrowDown");
	await expect(page.getByRole("menuitem", { name: "Delete" })).toBeFocused();
	await page.keyboard.press("Enter");
	const question = page.getByRole("alertdialog");
	await expect(question.getByRole("button", { name: "Cancel" })).toBeFocused();
	await page.keyboard.press("Tab");
	await page.keyboard.press("Enter");
	await expect(lines(page)).toHaveCount(1);
	await expect(section(page).locator("ol")).toBeFocused();
});

test("keeps the comment and the text when a change or delete fails", async ({
	page,
}) => {
	await makeBoard(page);
	await openCard(page);
	await post(page, "One");
	await failPosts(page);

	await change(page, " more");
	await save(page).click();
	await expect(
		page.getByText("Couldn't save the comment. Try again."),
	).toBeVisible();
	await expect(editBox(page)).toHaveText("One more");
	await page.keyboard.press("Escape");
	await expect(editBox(page)).toBeHidden();

	await pick(page, "Delete");
	await page
		.getByRole("alertdialog")
		.getByRole("button", { name: "Delete" })
		.click();
	await expect(
		page.getByText("Couldn't delete the comment. Try again."),
	).toBeVisible();
	await expect(lines(page).first()).toContainText("One");
});

test("asks before a changed comment is lost, in the dialog and on the page", {
	tag: "@desktop-only",
}, async ({ page }) => {
	const board = await makeBoard(page);
	await openCard(page);
	await post(page, "One");
	const question = page.getByRole("alertdialog", {
		name: "Leave without saving?",
	});
	const answer = (name: string) =>
		question.getByRole("button", { name }).click();

	await change(page, " more");
	await closeButton(page).click();
	await answer("Stay");
	await expect(editBox(page)).toBeFocused();
	await expect(editBox(page)).toHaveText("One more");
	await closeButton(page).click();
	await answer("Leave");
	await expect(page.getByRole("dialog")).toBeHidden();
	await expect(page.getByRole("button", { name: "Dig beds" })).toBeFocused();

	// Unchanged, it doesn't ask.
	await openCard(page);
	await expect(lines(page).first()).toContainText("One");
	await expect(editBox(page)).toBeHidden();
	await pick(page, "Edit");
	await expect(editBox(page)).toBeFocused();
	await closeButton(page).click();
	await expect(page.getByRole("dialog")).toBeHidden();

	await openCard(page);
	await change(page, " more");
	await cardDialog(page).getByRole("link", { name: "GAR-1" }).click();
	await answer("Leave");
	await expect(page.getByRole("dialog")).toBeHidden();
	await expect(page).toHaveURL(`${board}/cards/GAR-1`);

	await expect(editBox(page)).toBeHidden();
	await change(page, " more");
	const asked = page.waitForEvent("dialog");
	// Refused below, so it never finishes: not awaited.
	void page.reload().catch(() => null);
	const browserQuestion = await asked;
	expect(browserQuestion.type()).toBe("beforeunload");
	await browserQuestion.dismiss();

	const back = page.getByRole("main").getByRole("link", { name: "Garden" });
	await back.click();
	await answer("Stay");
	await expect(editBox(page)).toBeFocused();
	await back.click();
	await answer("Leave");
	await expect(page).toHaveURL(board);
});
