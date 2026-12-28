import {
	expect,
	type Locator,
	type Page,
	type Request,
	test,
} from "@playwright/test";

import { LIMITS } from "../src/features/board/limits";
import { signIn } from "./helpers/auth";
import { clickUntil } from "./helpers/click";
import { addColumn, openAddColumn } from "./helpers/columns";
import { goTo } from "./helpers/navigation";

// How much a User can create (#280): at a limit, each dialog that creates
// something saves nothing and names the limit. The limit on Cards is too high
// to reach here; its unit tests are in src/features/board/limits.test.ts.
// Runs at both viewports; each test signs in as its own new User.

const NAME = "Placeholder";

/** The button that creates a Board: "New", or "New board" while there are none. */
const NEW_BOARD = /^New( board)?$/;

/**
 * Creates one through the page (`create`, which names it NAME), then sends
 * the same request again, with other names, until there are `count`.
 */
async function fillUp(page: Page, count: number, create: () => Promise<void>) {
	const sent = page.waitForRequest(
		(request) =>
			request.method() === "POST" &&
			request.url().includes("/_serverFn/") &&
			(request.postData() ?? "").includes(NAME),
	);
	await create();
	const request: Request = await sent;
	const statuses = await page.evaluate(
		async ({ url, headers, body, name, more }) => {
			const statuses: number[] = [];
			for (let n = 1; n <= more; n++) {
				const response = await fetch(url, {
					method: "POST",
					headers,
					body: body.replaceAll(name, `Item ${n}`),
				});
				statuses.push(response.status);
			}
			return statuses;
		},
		{
			url: request.url(),
			headers: request.headers(),
			body: request.postData() ?? "",
			name: NAME,
			more: count - 1,
		},
	);
	expect(statuses).toEqual(Array(count - 1).fill(200));
}

/** Opens a dialog with one name field, fills it in and submits it. */
async function submitName(
	page: Page,
	button: string | RegExp,
	dialogName: string,
	name: string,
): Promise<Locator> {
	const dialog = page.getByRole("dialog", { name: dialogName });
	await clickUntil(
		page.getByRole("button", { name: button, exact: true }),
		dialog,
	);
	await dialog.getByRole("textbox").fill(name);
	await dialog.getByRole("textbox").press("Enter");
	return dialog;
}

/** Picks `item` from the Board's actions menu and returns the dialog it opens. */
async function pickFromMenu(page: Page, item: string, dialogName: string) {
	const menu = page.getByRole("menu");
	await clickUntil(page.getByRole("button", { name: "Board actions" }), menu);
	await menu.getByRole("menuitem", { name: item, exact: true }).click();
	const dialog = page.getByRole("dialog", { name: dialogName });
	await expect(dialog).toBeVisible();
	return dialog;
}

/** Signs in as a new User and opens a new Board of theirs. */
async function openNewBoard(page: Page) {
	await signIn(page);
	await expect(
		await submitName(page, NEW_BOARD, "New board", "Garden"),
	).toBeHidden();
	await page.getByRole("main").getByRole("link", { name: "Garden" }).click();
	await expect(page.getByRole("heading", { level: 1 })).toHaveText("Garden");
}

test("Boards stop at the limit, blank or from a Template", {
	tag: "@desktop-only",
}, async ({ page }) => {
	await signIn(page);
	await fillUp(page, LIMITS.boards, async () => {
		await expect(
			await submitName(page, NEW_BOARD, "New board", NAME),
		).toBeHidden();
	});

	const dialog = await submitName(page, NEW_BOARD, "New board", "One more");
	const message = "You can have at most 50 boards, archived ones included.";
	await expect(dialog.getByRole("alert")).toHaveText(message);

	await dialog.getByRole("switch", { name: "Use template" }).click();
	await dialog.getByRole("button", { name: "Create" }).click();
	await expect(dialog.getByRole("alert")).toHaveText(message);

	await page.reload();
	const boards = page.getByRole("main").getByRole("link");
	await expect(boards.filter({ hasText: "Item 49" })).toBeVisible();
	await expect(boards.filter({ hasText: "One more" })).toHaveCount(0);
});

test("Templates stop at the limit, new or made from a Board", async ({
	page,
}) => {
	await openNewBoard(page);
	await goTo(page, "Templates");
	await fillUp(page, LIMITS.templates, async () => {
		await submitName(page, "New", "New template", NAME);
		await expect(page.getByRole("heading", { level: 1 })).toHaveText(NAME);
	});

	const message = "You can have at most 20 templates.";
	await goTo(page, "Templates");
	const dialog = await submitName(page, "New", "New template", "One more");
	await expect(dialog.getByRole("alert")).toHaveText(message);
	await page.keyboard.press("Escape");
	await expect(dialog).toBeHidden();

	await goTo(page, "Boards");
	await page.getByRole("main").getByRole("link", { name: "Garden" }).click();
	const make = await pickFromMenu(
		page,
		"Make template",
		"New template from Garden",
	);
	await make.getByRole("textbox").fill("One more");
	await make.getByRole("textbox").press("Enter");
	await expect(make.getByRole("alert")).toHaveText(message);
});

test("Columns stop at the limit", async ({ page }) => {
	await openNewBoard(page);
	await fillUp(page, LIMITS.columns, async () => {
		await addColumn(page, NAME);
	});

	const dialog = await openAddColumn(page);
	await dialog.getByLabel("Name").fill("One more");
	await dialog.getByLabel("Name").press("Enter");
	await expect(dialog.getByRole("alert")).toHaveText(
		"A board or template can have at most 30 columns.",
	);
	await expect(dialog.getByLabel("Name")).toHaveValue("One more");
	await page.keyboard.press("Escape");
	await expect(dialog).toBeHidden();

	await page.reload();
	await expect(
		page
			.getByRole("list", { name: "Columns" })
			.getByRole("heading", { level: 2 }),
	).toHaveCount(LIMITS.columns);
});

test("Labels stop at the limit", async ({ page }) => {
	await openNewBoard(page);
	const panel = await pickFromMenu(page, "Labels", "Labels");
	const field = panel.getByRole("textbox", { name: "New label" });
	const labels = panel
		.getByRole("list", { name: "Board labels" })
		.getByRole("listitem");
	await fillUp(page, LIMITS.labels, async () => {
		await field.fill(NAME);
		await field.press("Enter");
		await expect(labels).toHaveCount(1);
	});

	await field.fill("One more");
	await field.press("Enter");
	await expect(panel.getByRole("alert")).toHaveText(
		"A board or template can have at most 50 labels.",
	);
	// The refusal also refreshed the panel: all the Labels, and not that one.
	await expect(labels).toHaveCount(LIMITS.labels);
});
