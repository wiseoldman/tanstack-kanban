import { expect, type Locator, type Page, test } from "@playwright/test";

import { signIn } from "./helpers/auth";
import { clickUntil } from "./helpers/click";
import { addColumn } from "./helpers/columns";
import { waitForHydration } from "./helpers/hydration";

// Card descriptions in Markdown (#274): typed, saved and shown formatted, in
// the Card dialog and the New card dialog. And the / menu, which inserts the
// formats (#275).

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
	await addColumn(page, "To do");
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

test("formats typed in the New card dialog are there after a reload", {
	tag: "@desktop-only",
}, async ({ page }) => {
	await openBoard(page);
	await openNewCard(page, "Dig beds");
	const box = description(newCard(page));
	await typeFormats(page, box);
	await expectFormats(box);
	await create(page);

	await page.reload();
	await expectFormats(description(await openCard(page, "Dig beds")));
});

test("formats typed in the Card dialog are there after a reload, and a link opens in a new tab", {
	tag: "@desktop-only",
}, async ({ page, context }) => {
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

test("opening and closing a Card saves nothing, and the keyboard alone gets in and out", {
	tag: "@desktop-only",
}, async ({ page }) => {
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

test("Ctrl+B and Cmd+B in a description or a comment leave the sidebar alone, and make text bold (#330)", async ({
	page,
	isMobile,
}) => {
	await openBoard(page);
	await openNewCard(page, "Dig beds");
	await create(page);
	const dialog = await openCard(page, "Dig beds");
	const sidebar = page.locator('[data-slot="sidebar"]');
	/** Expanded still, or on a phone, where it is the menu, closed. */
	const expectSidebarStill = async () => {
		if (isMobile) await expect(sidebar).toHaveCount(0);
		else await expect(sidebar).toHaveAttribute("data-state", "expanded");
	};

	for (const box of [
		description(dialog),
		dialog.getByRole("textbox", { name: "Write a comment" }),
	]) {
		await box.click();
		await page.keyboard.type("Dig ");
		// The platform's own key for bold: Cmd on a Mac, Ctrl elsewhere.
		await page.keyboard.press("ControlOrMeta+b");
		await expectSidebarStill();
		await page.keyboard.type("deep");
		await page.keyboard.press("ControlOrMeta+b");
		await expectSidebarStill();
		await page.keyboard.type(" today");
		await expect(box.locator("strong")).toHaveText("deep");
		await expect(box).toHaveText("Dig deep today");

		// Whichever of the two isn't bold here.
		for (const key of ["Control+b", "Meta+b"]) {
			await page.keyboard.press(key);
			await expectSidebarStill();
		}
	}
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

test("a description that is too long stays in the open dialog until it is shorter", {
	tag: "@desktop-only",
}, async ({ page }) => {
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

test("Make template and Use template keep the Markdown", {
	tag: "@desktop-only",
}, async ({ page }) => {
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

/** What the / menu offers, and the element that each format makes. */
const FORMATS = [
	["Heading 1", "h1"],
	["Heading 2", "h2"],
	["Heading 3", "h3"],
	["Bullet list", "ul > li"],
	["Ordered list", "ol > li"],
	["Blockquote", "blockquote"],
	["Code block", "pre"],
] as const;

const menu = (page: Page) => page.getByRole("listbox", { name: "Formats" });

/** Starts a line under the text that is there, out of any list or block. */
async function newLine(page: Page) {
	await page.keyboard.press("ControlOrMeta+End");
	for (let times = 0; times < 3; times++) await page.keyboard.press("Enter");
}

async function expectMenuFormats(box: Locator) {
	for (const [name, element] of FORMATS) {
		await expect(box.locator(element)).toHaveText(name);
	}
}

/** All of it is on the screen, and it is what is on top there. */
async function expectOnScreen(page: Page, element: Locator) {
	await expect(async () => {
		const box = await element.boundingBox();
		const size = page.viewportSize();
		if (!box || !size) throw new Error("not shown");
		expect(box.y).toBeGreaterThanOrEqual(0);
		expect(box.y + box.height).toBeLessThanOrEqual(size.height);
		expect(box.x).toBeGreaterThanOrEqual(0);
		expect(box.x + box.width).toBeLessThanOrEqual(size.width);
		expect(
			await element.evaluate((shown) => {
				const { x, y, width, height } = shown.getBoundingClientRect();
				const top = document.elementFromPoint(x + width / 2, y + height / 2);
				return shown.contains(top);
			}),
		).toBe(true);
	}).toPass();
}

test("the / menu inserts every format with the keyboard in the New card dialog", async ({
	page,
}) => {
	await openBoard(page);
	await openNewCard(page, "Dig beds");
	const box = description(newCard(page));
	await box.click();
	for (const [index, [name]] of FORMATS.entries()) {
		if (index > 0) await newLine(page);
		await page.keyboard.type("/");
		await expect(menu(page).getByRole("option")).toHaveText(
			FORMATS.map(([format]) => format),
		);
		for (let down = 0; down < index; down++) {
			await page.keyboard.press("ArrowDown");
		}
		await expect(
			menu(page).getByRole("option", { name, selected: true }),
		).toBeVisible();
		await page.keyboard.press("Enter");
		await expect(menu(page)).toBeHidden();
		await page.keyboard.type(name);
	}
	await expectMenuFormats(box);
	await create(page);

	await page.reload();
	await expectMenuFormats(description(await openCard(page, "Dig beds")));
});

test("the / menu inserts every format with a click or tap in the Card dialog, which saves nothing yet", async ({
	page,
	hasTouch,
}) => {
	await openBoard(page);
	await openNewCard(page, "Dig beds");
	await create(page);
	const dialog = await openCard(page, "Dig beds");
	const box = description(dialog);
	const posts: string[] = [];
	page.on("request", (request) => {
		if (request.method() === "POST") posts.push(request.url());
	});
	await box.click();
	for (const [index, [name]] of FORMATS.entries()) {
		if (index > 0) await newLine(page);
		await page.keyboard.type("/");
		const option = menu(page).getByRole("option", { name });
		await (hasTouch ? option.tap() : option.click());
		await expect(menu(page)).toBeHidden();
		await expect(box).toBeFocused();
		await page.keyboard.type(name);
	}
	await expectMenuFormats(box);
	expect(posts).toEqual([]);

	const save = saved(page);
	await dialog.getByRole("button", { name: "Close" }).click();
	await save;
	await page.reload();
	await expectMenuFormats(description(await openCard(page, "Dig beds")));
});

test("the / menu filters, and Escape closes it but not its dialog", async ({
	page,
}) => {
	await openBoard(page);
	await openNewCard(page, "Dig beds");
	await create(page);
	const dialog = await openCard(page, "Dig beds");
	const box = description(dialog);
	await box.click();
	await page.keyboard.type("/head");
	await expect(menu(page).getByRole("option")).toHaveText([
		"Heading 1",
		"Heading 2",
		"Heading 3",
	]);
	await page.keyboard.type("x");
	await expect(menu(page)).toBeHidden();
	await expect(dialog.getByText("No matching format").last()).toBeVisible();
	await page.keyboard.press("Backspace");
	await expect(menu(page)).toBeVisible();

	await page.keyboard.press("Escape");
	await expect(menu(page)).toBeHidden();
	await expect(dialog).toBeVisible();
	await expect(box).toBeFocused();
	await expect(box).toHaveText("/head");
	const save = saved(page);
	await page.keyboard.press("Escape");
	await expect(dialog).toBeHidden();
	await save;
});

for (const height of [720, 420, 300]) {
	test(`the / menu stays on a screen ${height} pixels high`, async ({
		page,
	}) => {
		await openBoard(page);
		await openNewCard(page, "Dig beds");
		await description(newCard(page)).click();
		// As high as a phone's keyboard leaves it, for the low ones.
		await page.setViewportSize({
			width: page.viewportSize()?.width ?? 412,
			height,
		});
		// The last line that the box shows.
		for (let line = 0; line < 12; line++) {
			await page.keyboard.type(`Bed ${line}`);
			await page.keyboard.press("Enter");
		}
		await page.keyboard.type("/");

		await expectOnScreen(page, menu(page).locator(".."));
		// Up goes to the last one, which may take scrolling.
		await page.keyboard.press("ArrowUp");
		const last = menu(page).getByRole("option", { name: "Code block" });
		await expectOnScreen(page, last);
		await page.keyboard.press("ArrowDown");
		await expectOnScreen(
			page,
			menu(page).getByRole("option", { name: "Heading 1" }),
		);
	});
}

test("Enter on an Android keyboard, which isn't a key, picks from the / menu", async ({
	page,
}, { project }) => {
	test.skip(project.name !== "phone", "only the phone project is Android");
	await openBoard(page);
	await openNewCard(page, "Dig beds");
	const box = description(newCard(page));
	await box.click();
	await page.keyboard.insertText("/quote");
	await expect(menu(page)).toBeVisible();
	await page.evaluate(() => document.execCommand("insertParagraph"));
	await expect(menu(page)).toBeHidden();
	await page.keyboard.insertText("Beds");

	await expect(box.locator("blockquote")).toHaveText("Beds");
	await expect(box).toHaveText("Beds");
});
