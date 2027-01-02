import { expect, type Locator, type Page, test } from "@playwright/test";

import { LIMITS } from "../src/features/board/limits";
import { signIn } from "./helpers/auth";
import { clickUntil } from "./helpers/click";
import { addColumn } from "./helpers/columns";
import { arrow, pickUpWithKeyboard } from "./helpers/drag";
import { waitForHydration } from "./helpers/hydration";
import { goTo } from "./helpers/navigation";
import { serverFnCalls } from "./helpers/server-calls";

// A User's own Templates (#117): New on /templates, editing one in the board
// view, Make template from a Board, Use template, the New dialog's picker,
// deleting, and Copy to workspace (#364). Runs at both viewports; each test
// signs in as its own new User.

const TEMPLATE_URL = /\/templates\/[0-9a-f-]{36}$/;
const BOARD_URL = /\/boards\/[0-9a-f-]{36}$/;

/** The header's actions menu button ("⋯"), on a Board or a Template. */
const menuButton = (page: Page) =>
	page.getByRole("button", {
		name: TEMPLATE_URL.test(page.url()) ? "Template actions" : "Board actions",
	});

/**
 * Picks `item` from the header's actions menu ("⋯") and waits for
 * `opened`. Clicks the menu button until the menu shows: a click before
 * hydration is lost.
 */
async function pickFromMenu(page: Page, item: string, opened: Locator) {
	const menu = page.getByRole("menu");
	await clickUntil(menuButton(page), menu);
	await menu.getByRole("menuitem", { name: item, exact: true }).click();
	await expect(opened).toBeVisible();
}

/** The Column names on the page, left to right. */
const columnNames = (page: Page) =>
	page
		.getByRole("list", { name: "Columns" })
		.getByRole("heading", { level: 2 });

/** The Card buttons in `column`, top to bottom. */
const cardsIn = (page: Page, column: string) =>
	page
		.getByRole("list", { name: `Cards in ${column}`, exact: true })
		.getByRole("button");

const heading = (page: Page) => page.getByRole("heading", { level: 1 });

/** The User's own Templates on /templates. */
const ownTemplates = (page: Page) =>
	page.getByRole("list", { name: "Your templates" });

/** Fills in and submits a one-name dialog opened by a button or menu item. */
async function nameIt(
	page: Page,
	opener: string | { menuItem: string },
	dialogName: string,
	name: string,
	submit: string,
) {
	const dialog = page.getByRole("dialog", { name: dialogName });
	if (typeof opener === "string") {
		await clickUntil(
			page.getByRole("button", { name: opener, exact: true }),
			dialog,
		);
	} else {
		await pickFromMenu(page, opener.menuItem, dialog);
	}
	await dialog.getByRole("textbox").fill(name);
	await dialog.getByRole("button", { name: submit, exact: true }).click();
	await expect(dialog).toBeHidden();
}

async function addCard(page: Page, column: string, title: string) {
	const dialog = page.getByRole("dialog", { name: "New card" });
	await clickUntil(
		page
			.getByRole("listitem", { name: column, exact: true })
			.getByRole("button", { name: "Add card" }),
		dialog,
	);
	const titleBox = dialog.getByRole("textbox", { name: "Title" });
	await titleBox.fill(title);
	await titleBox.press("Enter");
	await expect(dialog).toBeHidden();
	// Only the title: a Card on a Board also shows its identifier (#224).
	await expect(
		cardsIn(page, column).last().locator('[data-slot="card-title"]'),
	).toHaveText(title);
}

async function addLabel(page: Page, name: string) {
	const sheet = page.getByRole("dialog", { name: "Labels" });
	await pickFromMenu(page, "Labels", sheet);
	await sheet.getByRole("textbox", { name: "New label" }).fill(name);
	await sheet.getByRole("button", { name: "Add", exact: true }).click();
	await expect(
		sheet.getByRole("listitem", { name, exact: true }),
	).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(sheet).toBeHidden();
}

/** Puts the Label on the Card through the Card dialog's picker. */
async function labelCard(page: Page, title: string, label: string) {
	await page.getByRole("button", { name: title }).click();
	const dialog = page.getByRole("dialog", { name: title });
	await dialog.getByRole("button", { name: "Labels" }).click();
	const picker = page.getByRole("dialog", { name: "Labels" });
	await picker.getByRole("checkbox", { name: label }).click();
	await expect(picker.getByRole("checkbox", { name: label })).toBeChecked();
	await page.keyboard.press("Escape");
	await expect(picker).toBeHidden();
	await expect(dialog).toContainText(label);
	await page.keyboard.press("Escape");
	await expect(dialog).toBeHidden();
}

/** Creates an empty Template from New on /templates; it opens. */
async function newTemplate(page: Page, name: string) {
	await nameIt(page, "New", "New template", name, "Create");
	await expect(page).toHaveURL(TEMPLATE_URL);
	await expect(heading(page)).toHaveText(name);
}

test("New makes an empty Template, which edits like a Board and makes Boards", async ({
	page,
	isMobile,
}) => {
	await signIn(page, { path: "/templates" });
	await expect(page.getByText("None yet.", { exact: false })).toBeVisible();

	await newTemplate(page, "Sprint");
	await expect(page).toHaveTitle("Sprint · Templates · TanStack Kanban");
	await expect(page.getByText("No columns yet.")).toBeVisible();
	await expect(page.getByRole("button", { name: "Make template" })).toHaveCount(
		0,
	);
	await expect(
		page.getByRole("banner").getByRole("button", { name: "Use template" }),
	).toHaveCount(0);
	await expect(
		page.getByRole("button", { name: "Delete template" }),
	).toHaveCount(0);
	await expect(menuButton(page)).toBeVisible();

	// The first Column from the button on the empty Template, the next from
	// the menu.
	const addFirst = page.getByRole("button", { name: "Add column" });
	await addFirst.click();
	const firstColumn = page.getByRole("dialog", { name: "Add column" });
	await firstColumn.getByLabel("Name").fill("To do");
	await firstColumn.getByRole("button", { name: "Add", exact: true }).click();
	await expect(columnNames(page)).toHaveText(["To do"]);
	await expect(addFirst).toHaveCount(0);
	await expect(menuButton(page)).toBeFocused();
	await addColumn(page, "Done");
	await addCard(page, "To do", "Plan");
	await addCard(page, "To do", "Ship");
	// The page shows no Label ids, so take Bug's from the reply to the
	// request that created it: the one UUID in it that isn't the Template's.
	const created = page.waitForResponse(
		(response) =>
			response.url().includes("/_serverFn/") &&
			response.request().method() === "POST" &&
			(response.request().postData() ?? "").includes("Bug"),
	);
	await addLabel(page, "Bug");
	const templateURL = new URL(page.url());
	const templateId = templateURL.pathname.split("/").pop();
	const replyIds = (await (await created).text())
		.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g)
		?.filter((id) => id !== templateId);
	expect(replyIds).toHaveLength(1);
	const bugId = replyIds?.[0] ?? "";
	await labelCard(page, "Plan", "Bug");
	await expect(cardsIn(page, "To do")).toHaveText(["PlanBug", "Ship"]);

	// A Template has no Label filter, and `?labels=` hides no Cards.
	await expect(
		page.getByRole("button", { name: /Filter by label/ }),
	).toHaveCount(0);
	templateURL.searchParams.set("labels", bugId);
	await page.goto(templateURL.toString());
	await expect(heading(page)).toHaveText("Sprint");
	await expect(cardsIn(page, "To do")).toHaveText(["PlanBug", "Ship"]);
	templateURL.search = "";
	await page.goto(templateURL.toString());
	// A key pressed before hydration reaches nothing, so the drag below
	// would never start (#239).
	await waitForHydration(page);

	if (!isMobile) {
		// Columns drag like a Board's: Space, arrow, Space.
		await page.getByRole("button", { name: "Move column Done" }).focus();
		await pickUpWithKeyboard(page, "Column Done is over position 2 of 2.");
		await arrow(page, "ArrowLeft");
		await expect(
			page.getByText("Column Done is over position 1 of 2.", { exact: true }),
		).toBeAttached();
		await page.keyboard.press("Space");
		await expect(columnNames(page)).toHaveText(["Done", "To do"]);
	}

	await page.getByRole("button", { name: "Sprint", exact: true }).click();
	const nameBox = page.getByRole("textbox", { name: "Template name" });
	await nameBox.fill("Weekly");
	await nameBox.press("Enter");
	await expect(heading(page)).toHaveText("Weekly");

	await page.reload();
	await expect(heading(page)).toHaveText("Weekly");
	const columns = isMobile ? ["To do", "Done"] : ["Done", "To do"];
	await expect(columnNames(page)).toHaveText(columns);

	await page.goto("/templates");
	await expect(ownTemplates(page).getByRole("link")).toHaveText([
		/Weekly\s*2 columns · 1 label/,
	]);
	await ownTemplates(page)
		.getByRole("link", { name: /Weekly/ })
		.click();
	await expect(page).toHaveURL(TEMPLATE_URL);

	await nameIt(
		page,
		{ menuItem: "Use template" },
		"New board from Weekly",
		"Week 1",
		"Create board",
	);
	await expect(page).toHaveURL(BOARD_URL);
	await expect(heading(page)).toHaveText("Week 1");
	await expect(columnNames(page)).toHaveText(columns);
	// Numbered in Template order, under the Board key from "Week 1" (#224).
	await expect(cardsIn(page, "To do")).toHaveText(["PlanBugW1-1", "ShipW1-2"]);
});

test("Make template copies a Board into a new Template that the New dialog offers", async ({
	page,
}) => {
	await signIn(page);
	const newBoard = page.getByRole("dialog", { name: "New board" });
	await clickUntil(page.getByRole("button", { name: "New" }), newBoard);
	await newBoard.getByLabel("Name").fill("App");
	await newBoard.getByRole("button", { name: "Create" }).click();
	await page.getByRole("main").getByRole("link", { name: "App" }).click();
	await expect(page).toHaveURL(BOARD_URL);
	await addColumn(page, "Doing");
	await addCard(page, "Doing", "Login");
	await addLabel(page, "Bug");
	await labelCard(page, "Login", "Bug");

	await nameIt(
		page,
		{ menuItem: "Make template" },
		"New template from App",
		"Flow",
		"Create template",
	);
	await expect(page).toHaveURL(TEMPLATE_URL);
	await expect(heading(page)).toHaveText("Flow");
	await expect(columnNames(page)).toHaveText(["Doing"]);
	await expect(cardsIn(page, "Doing")).toHaveText(["LoginBug"]);

	// The New dialog lists own Templates after the built-in ones.
	await page.goto("/");
	await clickUntil(page.getByRole("button", { name: "New" }), newBoard);
	await newBoard.getByRole("switch", { name: "Use template" }).click();
	await expect(newBoard.getByRole("radio")).toHaveCount(3);
	await expect(
		newBoard.locator("label").filter({ has: page.getByRole("radio") }),
	).toHaveText([/Basic/, /Software Development/, /Flow\s*1 column · 1 label/]);
	await newBoard.getByRole("radio", { name: /Flow/ }).check();
	await newBoard.getByLabel("Name").fill("App 2");
	await newBoard.getByRole("button", { name: "Create" }).click();
	await expect(newBoard).toBeHidden();
	await page.getByRole("main").getByRole("link", { name: "App 2" }).click();
	await expect(columnNames(page)).toHaveText(["Doing"]);
	await expect(cardsIn(page, "Doing")).toHaveText(["LoginBugA2-1"]);
});

test("deletes a Template after confirming, leaving Boards made from it", async ({
	page,
}) => {
	await signIn(page, { path: "/templates" });
	await newTemplate(page, "Temp");
	await addColumn(page, "Only");
	await nameIt(
		page,
		{ menuItem: "Use template" },
		"New board from Temp",
		"Kept",
		"Create board",
	);
	await expect(page).toHaveURL(BOARD_URL);
	const board = page.url();

	await page.goto("/templates");
	await ownTemplates(page).getByRole("link", { name: /Temp/ }).click();
	await expect(heading(page)).toHaveText("Temp");
	const confirm = page.getByRole("alertdialog", {
		name: "Delete this template?",
	});
	await pickFromMenu(page, "Delete template", confirm);
	await confirm.getByRole("button", { name: "Cancel" }).click();
	await expect(confirm).toBeHidden();
	await expect(menuButton(page)).toBeFocused();
	await expect(heading(page)).toHaveText("Temp");

	await pickFromMenu(page, "Delete template", confirm);
	await confirm.getByRole("button", { name: "Delete", exact: true }).click();
	await expect(page).toHaveURL("/templates");
	await expect(page.getByText("None yet.", { exact: false })).toBeVisible();

	await page.goto(board);
	await expect(heading(page)).toHaveText("Kept");
	await expect(columnNames(page)).toHaveText(["Only"]);
});

test("the Templates are in the server's HTML, and aren't fetched again on load", {
	tag: "@desktop-only",
}, async ({ page }) => {
	await signIn(page, { path: "/templates" });
	await newTemplate(page, "Sprint");
	const html = await (await page.request.get("/templates")).text();
	expect(html).toMatch(/<span[^>]*>Sprint<\/span>/);

	const calls = serverFnCalls(page);
	await page.goto("/templates");
	await waitForHydration(page);
	await page.waitForLoadState("networkidle");

	await expect(ownTemplates(page).getByRole("link")).toHaveCount(1);
	expect(calls).toEqual([]);
});

test("the list and the New dialog follow a Template made, changed and deleted moments ago", {
	tag: "@desktop-only",
}, async ({ page }) => {
	const newBoard = page.getByRole("dialog", { name: "New board" });
	/** The Templates the New dialog offers, after the two built-in ones. */
	async function offered() {
		await page.getByRole("button", { name: "New board" }).click();
		await newBoard.getByRole("switch", { name: "Use template" }).click();
		const choices = await newBoard
			.locator("label")
			.filter({ has: page.getByRole("radio") })
			.allInnerTexts();
		await page.keyboard.press("Escape");
		await expect(newBoard).toBeHidden();
		return choices.slice(2).map((choice) => choice.replace(/\s+/g, " "));
	}

	// Both lists are cached before anything changes.
	await signIn(page);
	expect(await offered()).toEqual([]);
	await goTo(page, "Templates");

	await newTemplate(page, "Sprint");
	await goTo(page, "Boards");
	expect(await offered()).toEqual(["Sprint 0 columns · no labels"]);

	await goTo(page, "Templates");
	await ownTemplates(page).getByRole("link").click();
	await addColumn(page, "To do");
	await page.getByRole("button", { name: "Sprint", exact: true }).click();
	const nameBox = page.getByRole("textbox", { name: "Template name" });
	await nameBox.fill("Weekly");
	await nameBox.press("Enter");
	await expect(heading(page)).toHaveText("Weekly");
	await goTo(page, "Templates");
	// Read once, not waited for: the old name and counts never show.
	expect(await ownTemplates(page).getByRole("link").allInnerTexts()).toEqual([
		expect.stringMatching(/^Weekly\s+1 column · no labels$/),
	]);
	await goTo(page, "Boards");
	expect(await offered()).toEqual(["Weekly 1 column · no labels"]);

	await goTo(page, "Templates");
	await ownTemplates(page).getByRole("link").click();
	const confirm = page.getByRole("alertdialog", {
		name: "Delete this template?",
	});
	await pickFromMenu(page, "Delete template", confirm);
	await confirm.getByRole("button", { name: "Delete", exact: true }).click();
	await expect(
		page.getByRole("heading", { level: 1, name: "Templates" }),
	).toBeVisible();
	expect(await ownTemplates(page).count()).toBe(0);
	await goTo(page, "Boards");
	expect(await offered()).toEqual([]);
});

test("the list is still there after a long stay on a Template", {
	tag: "@desktop-only",
}, async ({ page }) => {
	await page.clock.install();
	await signIn(page, { path: "/templates" });
	await newTemplate(page, "Sprint");

	// React Query drops what no page has read for 5 minutes.
	await page.clock.fastForward("10:00");
	await goTo(page, "Templates");

	// Read once, not waited for: the list never shows empty.
	expect(await ownTemplates(page).getByRole("link").count()).toBe(1);
});

test("Make template and Use template show in the lists already opened", {
	tag: "@desktop-only",
}, async ({ page }) => {
	const boards = page.getByRole("main").getByRole("link");
	const newBoard = page.getByRole("dialog", { name: "New board" });
	await signIn(page);
	await clickUntil(page.getByRole("button", { name: "New board" }), newBoard);
	await newBoard.getByLabel("Name").fill("App");
	await newBoard.getByRole("button", { name: "Create" }).click();
	await expect(newBoard).toBeHidden();
	await goTo(page, "Templates");
	await goTo(page, "Boards");

	await boards.first().click();
	await nameIt(
		page,
		{ menuItem: "Make template" },
		"New template from App",
		"Flow",
		"Create template",
	);
	await expect(page).toHaveURL(TEMPLATE_URL);
	await goTo(page, "Templates");
	expect(await ownTemplates(page).getByRole("link").allInnerTexts()).toEqual([
		expect.stringMatching(/^Flow\s/),
	]);

	await ownTemplates(page).getByRole("link").click();
	await nameIt(
		page,
		{ menuItem: "Use template" },
		"New board from Flow",
		"App 2",
		"Create board",
	);
	await expect(page).toHaveURL(BOARD_URL);
	await goTo(page, "Boards");
	expect(await boards.allTextContents()).toEqual([
		"App 2 0 cards",
		"App 0 cards",
	]);
});

test("a Board made from a built-in Template shows on going straight to the Boards page", {
	tag: "@desktop-only",
}, async ({ page }) => {
	await signIn(page);
	await goTo(page, "Templates");
	await page.getByRole("link", { name: /^Basic/ }).click();
	await expect(heading(page)).toHaveText("Basic");
	await nameIt(
		page,
		"Use template",
		"New board from Basic",
		"Chores",
		"Create board",
	);
	await expect(page).toHaveURL(BOARD_URL);

	await goTo(page, "Boards");
	expect(
		await page.getByRole("main").getByRole("link").allTextContents(),
	).toEqual(["Chores 0 cards"]);
});

test("offline, creating a Template keeps the dialog open with an error", {
	tag: "@desktop-only",
}, async ({ page, context }) => {
	await signIn(page, { path: "/templates" });
	const dialog = page.getByRole("dialog", { name: "New template" });
	await clickUntil(
		page.getByRole("button", { name: "New", exact: true }),
		dialog,
	);
	await dialog.getByRole("textbox").fill("Sprint");
	await context.setOffline(true);
	await dialog.getByRole("button", { name: "Create", exact: true }).click();
	await expect(dialog.getByRole("alert")).toHaveText(
		"Couldn't create the template. Try again.",
	);
	await expect(dialog.getByRole("textbox")).toHaveValue("Sprint");
});

test("on a phone, Board and Template headers keep the name and every button on-screen", async ({
	page,
	isMobile,
}) => {
	test.skip(!isMobile, "phone layout only");
	const width = page.viewportSize()?.width ?? 0;

	/** The page's name shows, and each named button fits the screen. */
	async function fits(name: string, buttons: string[]) {
		await expect(heading(page)).toBeVisible();
		await expect(heading(page)).toContainText(name);
		for (const label of buttons) {
			const box = await page
				.getByRole("button", { name: label, exact: true })
				.boundingBox();
			if (!box) throw new Error(`${label} not on screen`);
			expect(box.x).toBeGreaterThanOrEqual(0);
			expect(box.x + box.width).toBeLessThanOrEqual(width);
		}
		expect(
			await page.evaluate(
				() => document.documentElement.scrollWidth > window.innerWidth,
			),
		).toBe(false);
	}

	await signIn(page, { path: "/templates" });
	await newTemplate(page, "Sprint");
	await fits("Sprint", ["Template actions"]);

	await nameIt(
		page,
		{ menuItem: "Use template" },
		"New board from Sprint",
		"Board",
		"Create board",
	);
	await expect(page).toHaveURL(BOARD_URL);
	await fits("Board", ["Filter by label", "Board actions"]);
});

/** Opens the Workspace switcher; a phone keeps it in the sidebar's sheet. */
async function openSwitcher(page: Page) {
	const openMenu = page.getByRole("button", { name: "Open menu" });
	const switcher = page.locator('[data-slot="current-workspace"]');
	await expect(openMenu.or(switcher)).toBeVisible();
	if (await openMenu.isVisible()) await openMenu.click();
	await clickUntil(switcher, page.getByRole("menu"));
}

/** Creates a Workspace from the switcher, which switches to it. */
async function createWorkspace(page: Page, name: string) {
	await openSwitcher(page);
	await page.getByRole("menuitem", { name: "Create workspace" }).click();
	const dialog = page.getByRole("dialog", { name: "Create workspace" });
	await dialog.getByLabel("Name").fill(name);
	await dialog.getByRole("button", { name: "Create" }).click();
	// On a phone, the sidebar's sheet goes too.
	await expect(page.getByRole("dialog")).toHaveCount(0);
}

async function switchTo(page: Page, name: string) {
	await openSwitcher(page);
	await page.getByRole("menuitem", { name, exact: true }).click();
	await expect(page.getByRole("dialog")).toHaveCount(0);
}

/** The Copy to workspace dialog of the Template called `name`. */
const copyDialog = (page: Page, name: string) =>
	page.getByRole("dialog", { name: `Copy ${name} to a workspace` });

test("Copy to workspace gives another Workspace its own copy of a Template", async ({
	page,
}) => {
	await signIn(page, { path: "/templates" });
	await newTemplate(page, "Sprint");
	await addColumn(page, "To do");
	await addColumn(page, "Done");
	await addCard(page, "To do", "Plan");
	await addCard(page, "To do", "Ship");
	await addLabel(page, "Bug");
	await labelCard(page, "Plan", "Bug");
	const original = page.url();

	// With one Workspace there is nowhere to copy to.
	await clickUntil(menuButton(page), page.getByRole("menu"));
	await expect(
		page.getByRole("menuitem", { name: "Copy to workspace" }),
	).toHaveCount(0);
	await page.keyboard.press("Escape");

	// Creating a Workspace leaves a Template's page for the list.
	await createWorkspace(page, "Home");
	await createWorkspace(page, "Work");
	await page.goto(original);
	await waitForHydration(page);

	const dialog = copyDialog(page, "Sprint");
	await pickFromMenu(page, "Copy to workspace", dialog);
	// The others only, not the Template's own.
	await expect(dialog.locator("label")).toHaveText(["Home", "Work"]);
	await dialog.getByRole("radio", { name: "Work" }).check();
	await dialog.getByRole("button", { name: "Copy" }).click();
	await expect(dialog).toBeHidden();
	await expect(page.getByText("Copied “Sprint” to Work.")).toBeVisible();
	// Still on the original, with the focus back on the menu.
	await expect(page).toHaveURL(original);
	await expect(menuButton(page)).toBeFocused();

	await goTo(page, "Templates");
	await switchTo(page, "Work");
	await expect(ownTemplates(page).getByRole("link")).toHaveText([
		/Sprint\s*2 columns · 1 label/,
	]);
	await ownTemplates(page).getByRole("link").click();
	await expect(columnNames(page)).toHaveText(["To do", "Done"]);
	await expect(cardsIn(page, "To do")).toHaveText(["PlanBug", "Ship"]);
	expect(page.url()).not.toBe(original);

	// A change to the copy doesn't reach the original.
	await addCard(page, "Done", "Only in the copy");
	await page.goto(original);
	await expect(cardsIn(page, "To do")).toHaveText(["PlanBug", "Ship"]);
	await expect(cardsIn(page, "Done")).toHaveCount(0);

	// A built-in Template shows in every Workspace, so it isn't offered.
	await page.goto("/templates/builtin/basic");
	await expect(heading(page)).toHaveText("Basic");
	await expect(
		page.getByRole("button", { name: "Template actions" }),
	).toHaveCount(0);
});

test("a copy past the limit on Templates saves nothing and says which", {
	tag: "@desktop-only",
}, async ({ page }) => {
	await signIn(page, { path: "/templates" });
	await createWorkspace(page, "Work");
	await switchTo(page, "Personal");
	const sent = page.waitForRequest(
		(request) =>
			request.method() === "POST" &&
			(request.postData() ?? "").includes("Placeholder"),
	);
	await newTemplate(page, "Placeholder");
	const request = await sent;
	// The same request again until the User has as many as they can.
	for (let n = 1; n < LIMITS.templates; n++) {
		const response = await page.request.post(request.url(), {
			headers: await request.allHeaders(),
			data: request.postData() ?? "",
		});
		expect(response.status()).toBe(200);
	}

	const dialog = copyDialog(page, "Placeholder");
	await pickFromMenu(page, "Copy to workspace", dialog);
	await dialog.getByRole("button", { name: "Copy" }).click();
	await expect(dialog.getByRole("alert")).toHaveText(
		`You can have at most ${LIMITS.templates} templates.`,
	);

	await page.keyboard.press("Escape");
	await goTo(page, "Templates");
	await switchTo(page, "Work");
	await expect(page.getByText("None yet.", { exact: false })).toBeVisible();
});

test("an unknown Template is not found", { tag: "@desktop-only" }, async ({
	page,
}) => {
	await signIn(page, {
		path: "/templates/00000000-0000-4000-8000-000000000000",
	});
	await expect(
		page.getByRole("heading", { name: "Template not found" }),
	).toBeVisible();
});
