import { expect, type Locator, type Page, test } from "@playwright/test";

import { signIn } from "./helpers/auth";
import { clickUntil } from "./helpers/click";
import { waitForHydration } from "./helpers/hydration";

// Card descriptions in Markdown (#274): typed, saved and shown formatted, in
// the Card dialog and the New card dialog.

const MARKDOWN = [
	"# Beds",
	"## Tools",
	"### Notes",
	"- Fork",
	"- Spade",
	"1. Dig",
	"2. Rake",
	"> Mind the roots",
];

const description = (within: Page | Locator) =>
	within.getByRole("textbox", { name: "Description" });

const newCard = (page: Page) => page.getByRole("dialog", { name: "New card" });

/** A new Board with one Column, "To do". */
async function openBoard(page: Page) {
	await signIn(page);
	const dialog = page.getByRole("dialog", { name: "New board" });
	await clickUntil(page.getByRole("button", { name: "New" }), dialog);
	await dialog.getByLabel("Name").fill("Garden");
	await dialog.getByRole("button", { name: "Create" }).click();
	await page.getByRole("main").getByRole("link", { name: "Garden" }).click();
	const column = page.getByRole("dialog", { name: "Add column" });
	await clickUntil(page.getByRole("button", { name: "Add column" }), column);
	await column.getByLabel("Name").fill("To do");
	await column.getByRole("button", { name: "Add", exact: true }).click();
	await expect(column).toBeHidden();
}

async function openNewCard(page: Page, title: string) {
	await clickUntil(
		page.getByRole("button", { name: "Add card" }),
		newCard(page),
	);
	await newCard(page).getByRole("textbox", { name: "Title" }).fill(title);
}

async function create(page: Page) {
	await newCard(page).getByRole("button", { name: "Create card" }).click();
	await expect(newCard(page)).toBeHidden();
}

async function openCard(page: Page, title: string) {
	const dialog = page.getByRole("dialog", { name: title });
	await clickUntil(page.getByRole("button", { name: title }), dialog);
	await expect(description(dialog)).toBeVisible();
	return dialog;
}

const saved = (page: Page) =>
	page.waitForResponse((response) => response.request().method() === "POST");

/** Types every format as Markdown, key by key. */
async function typeFormats(page: Page, box: Locator) {
	const type = (text: string) => page.keyboard.type(text);
	const enter = () => page.keyboard.press("Enter");
	await box.click();
	for (const heading of ["# Beds", "## Tools", "### Notes"]) {
		await type(heading);
		await enter();
	}
	await type("- Fork");
	await enter();
	await type("Spade");
	// Enter on an empty item ends the list.
	await enter();
	await enter();
	await type("1. Dig");
	await enter();
	await type("Rake");
	await enter();
	await enter();
	await type("> Mind the roots");
	await enter();
	await enter();
	await type("```");
	await enter();
	await type("dig()");
	// Three times to end the code block.
	await enter();
	await enter();
	await enter();
	await type("**soon** *maybe* ~~never~~ `now` ");
	await type("[plan](https://example.com/plan) done");
}

async function expectFormats(box: Locator) {
	for (const [level, name] of [
		[1, "Beds"],
		[2, "Tools"],
		[3, "Notes"],
	] as const) {
		await expect(box.getByRole("heading", { level, name })).toBeVisible();
	}
	await expect(box.locator("ul > li")).toHaveText(["Fork", "Spade"]);
	await expect(box.locator("ol > li")).toHaveText(["Dig", "Rake"]);
	await expect(box.locator("blockquote")).toHaveText("Mind the roots");
	await expect(box.locator("pre")).toHaveText("dig()");
	await expect(box.locator("strong")).toHaveText("soon");
	await expect(box.locator("em")).toHaveText("maybe");
	await expect(box.locator("s")).toHaveText("never");
	await expect(box.locator("p code")).toHaveText("now");
	await expect(box.getByRole("link", { name: "plan" })).toHaveAttribute(
		"href",
		"https://example.com/plan",
	);
	await expect(box.locator("p").last()).toHaveText(
		"soon maybe never now plan done",
	);
}

test("formats typed in the New card dialog are there after a reload", async ({
	page,
}) => {
	await openBoard(page);
	await openNewCard(page, "Dig beds");
	const box = description(newCard(page));
	await typeFormats(page, box);
	await expectFormats(box);
	await create(page);

	await page.reload();
	await expectFormats(description(await openCard(page, "Dig beds")));
});

test("formats typed in the Card dialog are there after a reload, and a link opens in a new tab", async ({
	page,
	context,
}) => {
	await context.route("https://example.com/**", (route) =>
		route.fulfill({ contentType: "text/html", body: "The plan" }),
	);
	await openBoard(page);
	await openNewCard(page, "Dig beds");
	await create(page);
	let dialog = await openCard(page, "Dig beds");
	await typeFormats(page, description(dialog));
	const save = saved(page);
	await dialog.getByRole("button", { name: "Close" }).click();
	await save;

	await page.reload();
	dialog = await openCard(page, "Dig beds");
	await expectFormats(description(dialog));

	const popup = context.waitForEvent("page");
	await description(dialog).getByRole("link", { name: "plan" }).click();
	const plan = await popup;
	await expect(plan).toHaveURL("https://example.com/plan");
	expect(await plan.evaluate(() => window.opener)).toBeNull();
	await expect(dialog).toBeVisible();
});

test("opening and closing a Card saves nothing, and the keyboard alone gets in and out", async ({
	page,
}) => {
	await openBoard(page);
	await openNewCard(page, "Dig beds");
	await description(newCard(page)).click();
	await page.keyboard.type("- Fork");
	await create(page);
	const posts: string[] = [];
	page.on("request", (request) => {
		if (request.method() === "POST") posts.push(request.url());
	});

	const dialog = await openCard(page, "Dig beds");
	await dialog.getByRole("textbox", { name: "Title" }).focus();
	await page.keyboard.press("Tab");
	await expect(description(dialog)).toBeFocused();
	await page.keyboard.press("Tab");
	await expect(description(dialog)).not.toBeFocused();
	await page.keyboard.press("Shift+Tab");
	await expect(description(dialog)).toBeFocused();
	await page.keyboard.press("Shift+Tab");
	await expect(dialog.getByRole("textbox", { name: "Title" })).toBeFocused();
	await page.keyboard.press("Escape");
	await expect(dialog).toBeHidden();

	await page.waitForLoadState("networkidle");
	expect(posts).toEqual([]);
});

/** The editor's own chunk. */
const EDITOR = /\/DescriptionEditor[^/]*\.js/;

test("the editor loads with the first dialog, not with the Board, and the dialog keeps its place", async ({
	page,
}) => {
	const context = page.context();
	await openBoard(page);

	// Without the editor there is a plain box, which takes the Markdown as it is.
	await context.route(EDITOR, (route) => route.abort());
	await page.reload();
	await openNewCard(page, "Dig beds");
	const compact = Array.from({ length: 6 }, (_, bed) => `# Bed ${bed}\nDig it`);
	await description(newCard(page)).fill(compact.join("\n"));
	await create(page);

	await context.unroute(EDITOR);
	let letGo = () => {};
	const release = new Promise<void>((resolve) => {
		letGo = resolve;
	});
	await context.route(EDITOR, async (route) => {
		await release;
		await route.continue();
	});
	const loaded: string[] = [];
	page.on("request", (request) => {
		if (EDITOR.test(request.url())) loaded.push(request.url());
	});
	await page.reload();
	await waitForHydration(page);
	await page.waitForLoadState("networkidle");
	expect(loaded).toEqual([]);

	const dialog = page.getByRole("dialog", { name: "Dig beds" });
	await clickUntil(page.getByRole("button", { name: "Dig beds" }), dialog);
	// Readable while the editor is on its way.
	await expect(dialog.getByText("# Bed 5")).toBeVisible();
	await expect(description(dialog)).toHaveCount(0);
	await dialog.evaluate((element) =>
		Promise.all(element.getAnimations().map((animation) => animation.finished)),
	);
	const before = await dialog.boundingBox();
	letGo();
	// Formatted, this text is taller.
	await expect(description(dialog).getByRole("heading")).toHaveCount(6);
	expect(await dialog.boundingBox()).toEqual(before);
	expect(loaded).not.toEqual([]);
});

test("a description that is too long stays in the open dialog until it is shorter", async ({
	page,
}) => {
	await openBoard(page);
	await openNewCard(page, "Dig beds");
	await description(newCard(page)).fill("a".repeat(10_000));
	await create(page);

	const dialog = await openCard(page, "Dig beds");
	await description(dialog).click();
	await page.keyboard.press("ControlOrMeta+End");
	await page.keyboard.type("b");
	await expect(dialog.getByRole("alert")).toHaveText(/^1 character too long/);
	await page.keyboard.press("Escape");
	await expect(
		page.getByText("The description is too long to save. Shorten it first."),
	).toBeVisible();
	await expect(dialog).toBeVisible();

	await description(dialog).focus();
	await page.keyboard.press("Backspace");
	await page.keyboard.press("Backspace");
	await expect(dialog.getByRole("alert")).toHaveCount(0);
	const save = saved(page);
	await page.keyboard.press("Escape");
	await expect(dialog).toBeHidden();
	await save;
});

test("Make template and Use template keep the Markdown", async ({ page }) => {
	await openBoard(page);
	await openNewCard(page, "Dig beds");
	// Pasted, so that all of it is read as Markdown at once.
	await description(newCard(page)).evaluate((box, text) => {
		const clipboardData = new DataTransfer();
		clipboardData.setData("text/plain", text);
		box.dispatchEvent(
			new ClipboardEvent("paste", { clipboardData, bubbles: true }),
		);
	}, MARKDOWN.join("\n\n"));
	await create(page);

	async function expectMarkdown() {
		const box = description(await openCard(page, "Dig beds"));
		await expect(box.getByRole("heading")).toHaveText([
			"Beds",
			"Tools",
			"Notes",
		]);
		await expect(box.locator("ul > li")).toHaveText(["Fork", "Spade"]);
		await expect(box.locator("ol > li")).toHaveText(["Dig", "Rake"]);
		await expect(box.locator("blockquote")).toContainText("Mind the roots");
		await page.keyboard.press("Escape");
	}
	async function make(menu: string, item: string, name: string, url: RegExp) {
		await clickUntil(
			page.getByRole("button", { name: menu }),
			page.getByRole("menu"),
		);
		await page.getByRole("menuitem", { name: item }).click();
		const dialog = page.getByRole("dialog");
		await dialog.getByLabel("Name").fill(name);
		await dialog.getByRole("button", { name: /^Create/ }).click();
		await page.waitForURL(url);
		await waitForHydration(page);
	}

	await make(
		"Board actions",
		"Make template",
		"Sprint",
		/\/templates\/[0-9a-f-]{36}$/,
	);
	await expectMarkdown();

	// A Template's Card is edited the same way.
	let dialog = await openCard(page, "Dig beds");
	await description(dialog).getByText("Mind the roots").click();
	await page.keyboard.press("End");
	await page.keyboard.type(" **and worms**");
	const save = saved(page);
	await page.keyboard.press("Escape");
	await save;
	await page.reload();
	dialog = await openCard(page, "Dig beds");
	await expect(description(dialog).locator("blockquote strong")).toHaveText(
		"and worms",
	);
	await page.keyboard.press("Escape");

	await make(
		"Template actions",
		"Use template",
		"Week 1",
		/\/boards\/[0-9a-f-]{36}$/,
	);
	await expectMarkdown();
});
