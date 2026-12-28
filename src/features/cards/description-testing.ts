import { screen } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";

/**
 * For tests of a dialog with a description in it. jsdom lays nothing out, and
 * the editor asks where its text is: nowhere, as far as these tests care.
 */
Range.prototype.getClientRects = () => Object.assign([], { item: () => null });
Range.prototype.getBoundingClientRect = () => new DOMRect();
document.elementFromPoint = () => null;
Element.prototype.scrollIntoView = () => {};
// jsdom has none; the editor makes an empty one to paste text itself.
globalThis.ClipboardEvent ??= class extends Event {
	clipboardData = null;
};

/** The description's editor, once it has loaded. */
export const descriptionBox = () =>
	screen.findByRole("textbox", { name: "Description" });

/** Types after the text that is there, as `user.type` does in an input. */
export async function typeDescription(user: UserEvent, text: string) {
	const box = await descriptionBox();
	await user.click(box);
	const selection = document.getSelection();
	selection?.selectAllChildren(box.lastElementChild ?? box);
	selection?.collapseToEnd();
	await user.keyboard(text);
}
