import { expect, type Page, type Request, test } from "@playwright/test";

import { signIn } from "./helpers/auth";
import { dialogLink } from "./helpers/card-link";
import { clickUntil } from "./helpers/click";
import { addColumn, openAddColumn } from "./helpers/columns";
import { arrow, nextFrame, pickUpWithKeyboard } from "./helpers/drag";
import { waitForHydration } from "./helpers/hydration";
import { returnToTab } from "./helpers/navigation";
import { serverFnCalls } from "./helpers/server-calls";

// How an open Board or Template gets its data, and what happens when fresh
// data arrives (#257): coming back to the tab after 30 seconds refreshes it,
// which must not disturb a drag, changes still being saved or text being
// typed. Changes made elsewhere are made in a second tab of the same User.
// Runs at both viewports; each test signs in as its own new User.

const heading = (page: Page) => page.getByRole("heading", { level: 1 });

const cards = (page: Page, columnName: string) =>
	page
		.getByRole("list", { name: `Cards in ${columnName}`, exact: true })
		.getByRole("button");

const cardTitles = (page: Page, columnName: string) =>
	cards(page, columnName).locator('[data-slot="card-title"]');

async function addCard(page: Page, title: string) {
	const dialog = page.getByRole("dialog", { name: "New card" });
	await clickUntil(
		page
			.getByRole("listitem", { name: "To do", exact: true })
			.getByRole("button", { name: "Add card" }),
		dialog,
	);
	const titleBox = dialog.getByRole("textbox", { name: "Title" });
	await titleBox.fill(title);
	await titleBox.press("Enter");
	await expect(dialog).toBeHidden();
	await expect(cardTitles(page, "To do").last()).toHaveText(title);
}

/**
 * Signs in as a new User and opens a Board with the Columns To do, In
 * progress and Done, and these Cards in To do. The page's clock can be moved.
 */
async function openBoard(page: Page, titles: string[]) {
	await page.clock.install();
	await signIn(page, { path: "/templates/builtin/basic" });
	const dialog = page.getByRole("dialog", { name: "New board from Basic" });
	await clickUntil(page.getByRole("button", { name: "Use template" }), dialog);
	await dialog.getByRole("textbox").fill("Garden");
	await dialog.getByRole("button", { name: "Create board" }).click();
	await expect(heading(page)).toHaveText("Garden");
	for (const title of titles) await addCard(page, title);
}

/** Signs in as a new User and opens a new, empty Template. */
async function openTemplate(page: Page) {
	await page.clock.install();
	await signIn(page, { path: "/templates" });
	const dialog = page.getByRole("dialog", { name: "New template" });
	await clickUntil(
		page.getByRole("button", { name: "New", exact: true }),
		dialog,
	);
	await dialog.getByRole("textbox").fill("Sprint");
	await dialog.getByRole("button", { name: "Create", exact: true }).click();
	await expect(heading(page)).toHaveText("Sprint");
}

/** Opens the same page in a second tab, to change it from elsewhere. */
async function elsewhere(page: Page) {
	const other = await page.context().newPage();
	await other.goto(page.url().replace(/\?.*/, ""));
	await waitForHydration(other);
	return other;
}

/**
 * Comes back to the tab after more than 30 seconds, which refreshes it. The
 * fresh data waits until `land` is called.
 */
async function startRefresh(page: Page) {
	await page.clock.fastForward("00:31");
	let release = () => {};
	const released = new Promise<void>((resolve) => {
		release = resolve;
	});
	const isRefresh = (request: Request) =>
		request.url().includes("/_serverFn/") && request.method() === "GET";
	await page.route("**/_serverFn/**", async (route) => {
		if (!isRefresh(route.request())) return route.fallback();
		await released;
		await route.continue();
	});
	const asked = page.waitForRequest(isRefresh);
	await returnToTab(page);
	const refresh = await asked;
	return {
		land: async () => {
			release();
			await (await refresh.response())?.finished();
			await nextFrame(page);
		},
	};
}

/** Comes back to the tab later, and gets the fresh data. */
async function comeBackLater(page: Page) {
	const { land } = await startRefresh(page);
	await land();
}

/** Deletes the open Board or Template from its actions menu. */
async function deleteFromMenu(page: Page, kind: "board" | "template") {
	await page.getByRole("button", { name: /actions$/ }).click();
	await page.getByRole("menuitem", { name: `Delete ${kind}` }).click();
	await page
		.getByRole("alertdialog")
		.getByRole("button", { name: "Delete", exact: true })
		.click();
	await expect(heading(page)).toHaveText(
		kind === "board" ? "Boards" : "Templates",
	);
}

for (const kind of ["Board", "Template"] as const) {
	test(`a ${kind} is in the server's HTML with its title, isn't fetched again on load, and its title follows a rename`, {
		tag: "@desktop-only",
	}, async ({ page }) => {
		if (kind === "Board") await openBoard(page, ["Dig beds"]);
		else await openTemplate(page);
		const name = kind === "Board" ? "Garden" : "Sprint";
		const suffix =
			kind === "Board" ? "TanStack Kanban" : "Templates · TanStack Kanban";
		const html = await (await page.request.get(page.url())).text();
		expect(html).toContain(`<title>${name} · ${suffix}</title>`);
		expect(html).toMatch(new RegExp(`<h1[^>]*>.*?${name}.*?</h1>`));
		if (kind === "Board") expect(html).toMatch(/>Dig beds</);

		const calls = serverFnCalls(page);
		await page.reload();
		await waitForHydration(page);
		await page.waitForLoadState("networkidle");
		expect(calls).toEqual([]);

		await page.getByRole("button", { name, exact: true }).click();
		const box = page.getByRole("textbox", { name: `${kind} name` });
		await box.fill("Allotment");
		await box.press("Enter");
		await expect(heading(page)).toHaveText("Allotment");
		await expect(page).toHaveTitle(`Allotment · ${suffix}`);
	});

	test(`a ${kind} deleted elsewhere becomes not found on coming back`, {
		tag: "@desktop-only",
	}, async ({ page }) => {
		if (kind === "Board") await openBoard(page, []);
		else await openTemplate(page);
		const other = await elsewhere(page);
		await deleteFromMenu(other, kind === "Board" ? "board" : "template");

		await comeBackLater(page);

		await expect(heading(page)).toHaveText(`${kind} not found`);
		await expect(page).toHaveTitle(`${kind} not found · TanStack Kanban`);
	});
}

test("changing a Board that was deleted elsewhere shows it is not found", {
	tag: "@desktop-only",
}, async ({ page }) => {
	await openBoard(page, []);
	const other = await elsewhere(page);
	await deleteFromMenu(other, "board");

	const dialog = await openAddColumn(page);
	await dialog.getByLabel("Name").fill("Later");
	await dialog.getByRole("button", { name: "Add", exact: true }).click();

	await expect(heading(page)).toHaveText("Board not found");
});

test("a refresh keeps the text being typed in the open Card, and it wins when saved", {
	tag: "@desktop-only",
}, async ({ page }) => {
	await openBoard(page, ["Dig beds"]);
	const other = await elsewhere(page);
	await cards(page, "To do").first().click();
	const description = page.getByRole("textbox", { name: "Description" });
	await description.fill("With the fork.");

	await cards(other, "To do").first().click();
	await other.getByRole("textbox", { name: "Title" }).fill("Dig deep");
	await other.getByRole("textbox", { name: "Title" }).press("Enter");
	await other.getByRole("textbox", { name: "Description" }).fill("By hand.");
	await other.getByRole("button", { name: "Close" }).click();
	await expect(cardTitles(other, "To do")).toHaveText(["Dig deep"]);
	await other.waitForLoadState("networkidle");

	await comeBackLater(page);
	await expect(page.getByRole("textbox", { name: "Title" })).toHaveValue(
		"Dig deep",
	);
	await expect(description).toHaveText("With the fork.");

	const saved = page.waitForResponse(
		(response) => response.request().method() === "POST",
	);
	await page.getByRole("button", { name: "Close" }).click();
	await saved;
	await page.goto(page.url());
	await cards(page, "To do").first().click();
	await expect(description).toHaveText("With the fork.");
});

test("the open Card closes when it was deleted elsewhere", {
	tag: "@desktop-only",
}, async ({ page }) => {
	await openBoard(page, ["Dig beds", "Sow peas"]);
	const other = await elsewhere(page);
	await cards(page, "To do").first().click();
	const dialog = page.getByRole("dialog", { name: "Dig beds" });
	await expect(dialog).toBeVisible();

	await cards(other, "To do").first().click();
	await other.getByRole("button", { name: "Card actions" }).click();
	await other.getByRole("menuitem", { name: "Delete card" }).click();
	await other
		.getByRole("alertdialog")
		.getByRole("button", { name: "Delete" })
		.click();
	await expect(cardTitles(other, "To do")).toHaveText(["Sow peas"]);

	await comeBackLater(page);
	await expect(dialog).toBeHidden();
	await expect(cardTitles(page, "To do")).toHaveText(["Sow peas"]);
	// The Board's address again, not the deleted Card's.
	await expect(page).toHaveURL(/\/boards\/[0-9a-f-]{36}$/);
});

test("a refresh while a move is saving shows what is new, and never the old place", {
	tag: "@desktop-only",
}, async ({ page }) => {
	await openBoard(page, ["Dig beds", "Sow peas"]);
	const other = await elsewhere(page);
	await addCard(other, "Buy seeds");

	let release = () => {};
	const released = new Promise<void>((resolve) => {
		release = resolve;
	});
	await page.route("**/_serverFn/**", async (route) => {
		if (route.request().method() === "POST") await released;
		await route.continue();
	});
	await cards(page, "To do").first().click();
	await page.getByRole("button", { name: /^Column: / }).click();
	await page.getByRole("menuitemradio", { name: "Done" }).click();
	const dialog = page.getByRole("dialog", { name: "Dig beds" });
	await dialog.getByRole("button", { name: "Close" }).click();
	await expect(dialog).toBeHidden();
	await expect(cardTitles(page, "Done")).toHaveText(["Dig beds"]);

	// Every set of titles To do shows from here on, however briefly.
	await page.evaluate(() => {
		const list = document.querySelector('[aria-label="Cards in To do"]');
		const seen: string[] = [];
		new MutationObserver(() => {
			const titles = [
				...(list?.querySelectorAll('[data-slot="card-title"]') ?? []),
			].map((title) => title.textContent);
			seen.push(titles.join());
		}).observe(list as Node, { subtree: true, childList: true });
		(window as unknown as { seen: string[] }).seen = seen;
	});

	await comeBackLater(page);
	await expect(cardTitles(page, "To do")).toHaveText(["Sow peas", "Buy seeds"]);
	await expect(cardTitles(page, "Done")).toHaveText(["Dig beds"]);
	release();
	await page.waitForLoadState("networkidle");

	await expect(cardTitles(page, "Done")).toHaveText(["Dig beds"]);
	const seen = await page.evaluate(
		() => (window as unknown as { seen: string[] }).seen,
	);
	expect(new Set(seen)).toEqual(new Set(["Sow peas,Buy seeds"]));
	await page.reload();
	await expect(cardTitles(page, "Done")).toHaveText(["Dig beds"]);
});

test("offline, a move goes back with a message, and isn't sent later", {
	tag: "@desktop-only",
}, async ({ page, context }) => {
	await openBoard(page, ["Dig beds"]);
	await cards(page, "To do").first().click();
	const dialog = page.getByRole("dialog", { name: "Dig beds" });
	// Opening the Card needs the network, so the dialog must be up before it goes.
	await expect(dialog.getByRole("button", { name: /^Column: / })).toBeVisible();

	await context.setOffline(true);
	await dialog.getByRole("button", { name: /^Column: / }).click();
	await page.getByRole("menuitemradio", { name: "Done" }).click();
	await expect(
		page.getByText("Couldn't move the card, so it's back where it was."),
	).toBeVisible();
	await expect(
		dialog.getByRole("button", { name: "Column: To do" }),
	).toBeVisible();

	const sent: string[] = [];
	page.on("request", (request) => {
		if (request.method() === "POST") sent.push(request.url());
	});
	await context.setOffline(false);
	await page.waitForLoadState("networkidle");
	expect(sent).toEqual([]);
	await page.goto(dialogLink(page));
	await expect(
		dialog.getByRole("button", { name: "Column: To do" }),
	).toBeVisible();
});

test.describe("on a desktop", () => {
	test.skip(({ isMobile }) => isMobile, "dragging with the keyboard");

	test("a refresh during a Card's drag changes nothing until the drop, which lands where it was aimed", async ({
		page,
	}) => {
		await openBoard(page, ["Dig beds", "Sow peas"]);
		const other = await elsewhere(page);
		await addCard(other, "Buy seeds");

		// dnd-kit ends a drag when the tab is hidden or shown, so the refresh is
		// already on its way when this one starts.
		const refresh = await startRefresh(page);
		await cards(page, "To do").nth(1).focus();
		await pickUpWithKeyboard(
			page,
			/^Card Sow peas is over position 2 of 2 in column To do\.$/,
		);
		await refresh.land();
		await arrow(page, "ArrowUp");
		// Still picked up, among the two Cards it was picked up from.
		await expect(
			page.getByText("Card Sow peas is over position 1 of 2 in column To do.", {
				exact: true,
			}),
		).toBeAttached();
		await page.keyboard.press("Space");

		const order = ["Sow peas", "Dig beds", "Buy seeds"];
		await expect(cardTitles(page, "To do")).toHaveText(order);
		await page.waitForLoadState("networkidle");
		await page.reload();
		await expect(cardTitles(page, "To do")).toHaveText(order);
	});

	test("a Card dropped where it was picked up stays there, whatever a refresh brought", async ({
		page,
	}) => {
		await openBoard(page, ["Dig beds", "Sow peas"]);
		const other = await elsewhere(page);
		await addCard(other, "Buy seeds");

		const refresh = await startRefresh(page);
		await cards(page, "To do").nth(1).focus();
		await pickUpWithKeyboard(
			page,
			"Card Sow peas is over position 2 of 2 in column To do.",
		);
		await refresh.land();
		await page.keyboard.press("Space");

		await expect(cardTitles(page, "To do")).toHaveText([
			"Dig beds",
			"Sow peas",
			"Buy seeds",
		]);
	});

	test("a refresh during a Column's drag changes nothing until the drop", async ({
		page,
	}) => {
		await openBoard(page, []);
		const other = await elsewhere(page);
		await addColumn(other, "Later");
		const names = page
			.getByRole("list", { name: "Columns" })
			// The dragged Column's own is hidden under its copy.
			.getByRole("heading", { level: 2, includeHidden: true });

		// dnd-kit ends a drag when the tab is hidden or shown, so the refresh is
		// already on its way when this one starts.
		const refresh = await startRefresh(page);
		await page.getByRole("button", { name: "Move column Done" }).focus();
		await pickUpWithKeyboard(page, "Column Done is over position 3 of 3.");
		await refresh.land();
		await expect(names).toHaveCount(3);
		await arrow(page, "ArrowLeft");
		await expect(
			page.getByText("Column Done is over position 2 of 3.", { exact: true }),
		).toBeAttached();
		await page.keyboard.press("Space");

		await expect(names).toHaveText(["To do", "Done", "In progress", "Later"]);
	});
});
