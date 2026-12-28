import { expect, type Locator, type Page, test } from "@playwright/test";

import { signIn } from "./helpers/auth";
import { clickUntil } from "./helpers/click";
import { addColumn } from "./helpers/columns";
import { complaints } from "./helpers/complaints";
import { waitForHydration } from "./helpers/hydration";

// A Card's description and comments never show as raw Markdown while they load
// (#337): on the Card's page, opened and refreshed, and in the first dialog
// after loading a Board or a Template. It checks every frame, as the raw
// Markdown used to show for less than half a second. Runs at both viewports,
// but for being offline; each test signs in as its own new User.

/** Long enough that React could send it apart from the rest of the page. */
const DESCRIPTION = `## Goal

Dig **deep** beds.

${Array.from({ length: 60 }, (_, bed) => `- Bed ${bed}: **dig** and *rake*`).join("\n")}`;
const COMMENT = "Use the **fork**";
/** What shows only when one of them is raw. */
const RAW = ["## Goal", "**"];

/** The formats, and the editor, which needs them too. */
const FORMATS = /\/(FormattedText|description-markdown)[^/]*\.js/;
const EDITOR = /\/DescriptionEditor[^/]*\.js/;

const newCard = (page: Page) => page.getByRole("dialog", { name: "New card" });
const cardDialog = (page: Page) =>
	page.getByRole("dialog", { name: "Dig beds" });
const description = (within: Page | Locator) =>
	within.getByRole("textbox", { name: "Description" });
const comments = (within: Page | Locator) =>
	within.getByRole("list", { name: "comments and activity" });

async function paste(box: Locator, markdown: string) {
	await box.click();
	await box.evaluate((element, text) => {
		const clipboardData = new DataTransfer();
		clipboardData.setData("text/plain", text);
		element.dispatchEvent(
			new ClipboardEvent("paste", { clipboardData, bubbles: true }),
		);
	}, markdown);
}

/** Makes a Board (key GAR) with a commented Card; gives the Board's address. */
async function makeBoard(page: Page): Promise<string> {
	await signIn(page);
	const newBoard = page.getByRole("dialog", { name: "New board" });
	await clickUntil(page.getByRole("button", { name: "New" }), newBoard);
	await newBoard.getByLabel("Name").fill("Garden");
	await newBoard.getByRole("button", { name: "Create" }).click();
	await page.getByRole("main").getByRole("link", { name: "Garden" }).click();
	await addColumn(page, "To do");
	const board = page.url();
	await clickUntil(
		page.getByRole("button", { name: "Add card" }),
		newCard(page),
	);
	await newCard(page).getByRole("textbox", { name: "Title" }).fill("Dig beds");
	await paste(description(newCard(page)), DESCRIPTION);
	await newCard(page).getByRole("button", { name: "Create card" }).click();
	await expect(newCard(page)).toBeHidden();

	await openDialog(page);
	const box = cardDialog(page).getByRole("textbox", {
		name: "Write a comment",
	});
	await paste(box, COMMENT);
	await cardDialog(page)
		.getByRole("button", { name: "Comment", exact: true })
		.click();
	await expect(comments(page).locator("strong")).toHaveText("fork");
	return board;
}

const openDialog = (page: Page) =>
	clickUntil(
		page.getByRole("button", { name: /Dig beds/ }).first(),
		cardDialog(page),
	);

interface Frame {
	/** Text that is raw Markdown, if any is on screen. */
	raw: string | undefined;
	/** The formatted description is there, and where the part under it starts. */
	description: boolean;
	below: number | undefined;
	/** The formatted comment is there. */
	comment: boolean;
}

/** From the next page load on, notes what every frame shows. */
async function watchFrames(page: Page) {
	await page.addInitScript((raw) => {
		const frames: Frame[] = [];
		Object.assign(window, { frames });
		const isShown = (selector: string, text: string) =>
			[...document.querySelectorAll<HTMLElement>(selector)].some(
				(element) => element.textContent === text && element.checkVisibility(),
			);
		function look() {
			requestAnimationFrame(look);
			// Only text that is on screen, so not the page's data in a script.
			// biome-ignore lint/performance/useDomNodeTextContent: textContent has that data.
			const text = document.body?.innerText ?? "";
			const below = document.querySelector(
				'[aria-label="Comments and activity"]',
			);
			const scrolled =
				window.scrollY +
				(document.querySelector("[role=dialog]")?.scrollTop ?? 0);
			frames.push({
				raw: raw.find((each) => text.includes(each)),
				description: isShown(".card-description h2", "Goal"),
				below: below && Math.round(below.getBoundingClientRect().y + scrolled),
				comment: isShown(".card-description strong", "fork"),
			} as Frame);
		}
		requestAnimationFrame(look);
	}, RAW);
}

/** The frames until now; the page must have settled. */
async function framesOf(page: Page): Promise<Frame[]> {
	await page.waitForTimeout(500);
	return page.evaluate(() => (window as never as { frames: Frame[] }).frames);
}

/** No raw Markdown, and what was formatted stays that. */
function expectSteady(frames: Frame[], { still }: { still: boolean }) {
	expect(frames.length).toBeGreaterThan(5);
	expect(frames.filter(({ raw }) => raw)).toEqual([]);
	for (const part of ["description", "comment"] as const) {
		const first = frames.findIndex((frame) => frame[part]);
		expect(first, `${part} is formatted`).toBeGreaterThanOrEqual(0);
		expect(
			frames.slice(first).filter((frame) => !frame[part]),
			`${part} stays formatted`,
		).toEqual([]);
	}
	if (!still) return;
	const places = frames.filter((f) => f.description).map((f) => f.below);
	expect(new Set(places).size, `one place: ${[...new Set(places)]}`).toBe(1);
}

/** Holds back the files that match until it is told to let them go. */
async function hold(page: Page, files: RegExp) {
	let letGo = () => {};
	const release = new Promise<void>((resolve) => {
		letGo = resolve;
	});
	await page.route(files, async (route) => {
		await release;
		await route.continue();
	});
	return () => letGo();
}

/** The description's editor and the comment are there. */
async function expectLoaded(within: Page | Locator) {
	await expect(
		description(within).getByRole("heading", { name: "Goal" }),
	).toBeVisible();
	await expect(comments(within).locator("strong")).toHaveText("fork");
}

test("the Card's page is formatted in the server's HTML and in every frame, opened and refreshed", async ({
	page,
}) => {
	const card = `${await makeBoard(page)}/cards/GAR-1`;
	const html = await (await page.request.get(card)).text();
	const sent = await page.evaluate((markup) => {
		const sentPage = new DOMParser().parseFromString(markup, "text/html");
		// What waits in a hidden element for a script isn't on the page yet.
		for (const later of sentPage.querySelectorAll("[hidden], script")) {
			later.remove();
		}
		const box = sentPage.querySelector(".card-description");
		return {
			heading: box?.querySelector("h2")?.textContent,
			items: box?.querySelectorAll("li").length,
			text: sentPage.body.textContent ?? "",
		};
	}, html);
	expect(sent.heading).toBe("Goal");
	expect(sent.items).toBe(60);
	for (const raw of RAW) expect(sent.text).not.toContain(raw);

	const seen = complaints(page);
	await watchFrames(page);
	await page.goto(card);
	await expectLoaded(page);
	expectSteady(await framesOf(page), { still: true });

	await page.reload();
	await expectLoaded(page);
	expectSteady(await framesOf(page), { still: true });
	expect(seen).toEqual([]);
});

test("the Card's page keeps the server's formatted text while the formats and the editor are slow", async ({
	page,
}) => {
	const card = `${await makeBoard(page)}/cards/GAR-1`;
	const seen = complaints(page);
	await watchFrames(page);
	const loadFormats = await hold(page, FORMATS);
	const loadEditor = await hold(page, EDITOR);

	await page.goto(card);
	await waitForHydration(page);
	await expect(page.getByText("Loading the comments")).toHaveCount(0);
	await expect(page.getByRole("heading", { name: "Goal" })).toBeVisible();
	await expect(description(page)).toHaveCount(0);
	await page.waitForTimeout(300);
	loadFormats();
	await expect(comments(page).locator("strong")).toHaveText("fork");
	await expect(description(page)).toHaveCount(0);
	await page.waitForTimeout(300);
	loadEditor();

	await expectLoaded(page);
	expectSteady(await framesOf(page), { still: true });
	expect(seen).toEqual([]);
});

test("the first Card opened on a Board or a Template is formatted from the start", async ({
	page,
}) => {
	const board = await makeBoard(page);
	await watchFrames(page);

	// Loaded in the background, before any Card is opened.
	const editor = page.waitForResponse(EDITOR);
	await page.goto(board);
	await editor;
	await page.waitForLoadState("networkidle");
	await openDialog(page);
	await expectLoaded(cardDialog(page));
	const frames = await framesOf(page);
	expectSteady(frames, { still: false });
	const opened = frames.findIndex(({ below }) => below != null);
	expect(frames[opened]?.description, "formatted when it opens").toBe(true);
	await page.keyboard.press("Escape");

	await clickUntil(
		page.getByRole("button", { name: "Board actions" }),
		page.getByRole("menu"),
	);
	await page.getByRole("menuitem", { name: "Make template" }).click();
	const newTemplate = page.getByRole("dialog");
	await newTemplate.getByLabel("Template name").fill("Garden");
	await newTemplate.getByRole("button", { name: "Create template" }).click();
	await page.waitForURL(/\/templates\/[0-9a-f-]{36}$/);
	const again = page.waitForResponse(EDITOR);
	await page.reload();
	await again;
	await page.waitForLoadState("networkidle");
	await openDialog(page);
	await expect(
		description(cardDialog(page)).getByRole("heading", { name: "Goal" }),
	).toBeVisible();
	const onTemplate = await framesOf(page);
	expect(onTemplate.filter(({ raw }) => raw)).toEqual([]);
	expect(onTemplate.some((frame) => frame.description)).toBe(true);
});

test("the Board works without the formats, and a Card opened before them shows a placeholder", async ({
	page,
}) => {
	const board = await makeBoard(page);
	await watchFrames(page);
	const loadFormats = await hold(page, FORMATS);
	const loadEditor = await hold(page, EDITOR);

	await page.goto(board);
	await openDialog(page);
	const dialog = cardDialog(page);
	await expect(dialog.locator("[data-slot=skeleton]").first()).toBeVisible();
	await expect(dialog.getByText("Goal")).toHaveCount(0);
	await page.waitForTimeout(300);
	loadFormats();
	await expect(dialog.getByRole("heading", { name: "Goal" })).toBeVisible();
	loadEditor();

	await expectLoaded(dialog);
	expectSteady(await framesOf(page), { still: false });
});

test("a link to the Card's page doesn't wait for the formats", {
	tag: "@desktop-only",
}, async ({ page }) => {
	const board = await makeBoard(page);
	const loadFormats = await hold(page, FORMATS);
	await page.goto(board);
	await openDialog(page);

	await cardDialog(page).getByRole("link", { name: "GAR-1" }).click();
	await expect(cardDialog(page)).toBeHidden();
	await expect(page.getByRole("link", { name: "Garden" })).toBeVisible();
	await expect(page.locator("[data-slot=skeleton]").first()).toBeVisible();
	loadFormats();
	await expectLoaded(page);
});

test("offline, the page keeps its formatted text until the plain box takes over", {
	tag: "@desktop-only",
}, async ({ page }) => {
	const board = await makeBoard(page);
	await page.route(FORMATS, (route) => route.abort());
	await page.route(EDITOR, (route) => route.abort());

	await page.goto(`${board}/cards/GAR-1`);
	await expect(description(page)).toHaveValue(DESCRIPTION);
	await expect(comments(page)).toContainText(COMMENT);

	await page.goto(board);
	await openDialog(page);
	await expect(description(cardDialog(page))).toHaveValue(DESCRIPTION);
	await expect(comments(cardDialog(page))).toContainText(COMMENT);
});
