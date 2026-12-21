import { expect, type Page } from "@playwright/test";

/**
 * Waits two frames: dnd-kit measures what it can drop on after a pick-up or a
 * move, and ignores keys that come before. A person is never that quick.
 */
export function nextFrame(page: Page): Promise<unknown> {
	return page.evaluate(
		() =>
			new Promise((painted) =>
				requestAnimationFrame(() => requestAnimationFrame(painted)),
			),
	);
}

/**
 * Presses Space on the focused drag handle or Card, then waits until dnd-kit
 * is listening for the next key: it has said where the item is (`announced`,
 * what a screen reader hears) and the page has painted. Focus the item first.
 */
export async function pickUpWithKeyboard(
	page: Page,
	announced: string | RegExp,
): Promise<void> {
	await page.keyboard.press("Space");
	await expect(
		typeof announced === "string"
			? page.getByText(announced, { exact: true })
			: page.getByText(announced),
	).toBeAttached();
	await nextFrame(page);
}

/** Presses an arrow key during a keyboard drag, once the page has painted. */
export async function arrow(
	page: Page,
	key: "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown",
): Promise<void> {
	await nextFrame(page);
	await page.keyboard.press(key);
}
