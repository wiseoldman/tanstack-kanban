import { act, fireEvent, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { pannedScrollLeft, startsPan, useDragToPan } from "./use-drag-to-pan";

/**
 * A Columns list as the board renders it, with jsdom's missing layout faked:
 * it is `scrollWidth` wide inside and `clientWidth` wide on screen, and its
 * `scrollLeft` keeps what is set, as a browser's would.
 */
function columnsList({ scrollWidth = 1200, clientWidth = 800 } = {}) {
	const list = document.createElement("ol");
	list.innerHTML = `
		<li data-testid="column">
			<div data-testid="header">
				<button type="button" data-testid="handle"><svg data-testid="grip"></svg></button>
				<h2><button type="button" data-testid="name">To do</button></h2>
				<input data-testid="rename" />
			</div>
			<ul><li><button type="button" data-testid="card">Buy seeds</button></li></ul>
			<a href="/" data-testid="link">A link</a>
			<textarea data-testid="text"></textarea>
			<div role="button" tabindex="0" data-testid="role-button">Role button</div>
		</li>`;
	let scrollLeft = 0;
	Object.defineProperties(list, {
		scrollWidth: { configurable: true, get: () => scrollWidth },
		clientWidth: { configurable: true, get: () => clientWidth },
		scrollLeft: {
			configurable: true,
			get: () => scrollLeft,
			set: (value: number) => {
				scrollLeft = Math.max(0, Math.min(value, scrollWidth - clientWidth));
			},
		},
	});
	document.body.append(list);
	const byTestId = (testId: string) => {
		const element = list.querySelector(`[data-testid="${testId}"]`);
		if (!element) throw new Error(`no ${testId}`);
		return element;
	};
	return { list, byTestId };
}

afterEach(async () => {
	document.body.innerHTML = "";
	// Lets the guard against a pan's closing click lapse, as a browser
	// does before the next press.
	await new Promise((lapsed) => setTimeout(lapsed, 0));
});

describe("startsPan", () => {
	it("starts a pan on empty board space: the list, a Column, its header", () => {
		const { list, byTestId } = columnsList();

		expect(startsPan(list, list)).toBe(true);
		expect(startsPan(byTestId("column"), list)).toBe(true);
		expect(startsPan(byTestId("header"), list)).toBe(true);
	});

	it("leaves Cards, handles, buttons, links and text fields to what they do", () => {
		const { list, byTestId } = columnsList();

		for (const testId of [
			"card",
			"handle",
			"grip",
			"name",
			"rename",
			"link",
			"text",
			"role-button",
		]) {
			expect(startsPan(byTestId(testId), list), testId).toBe(false);
		}
	});

	it("doesn't start a pan outside the list, as in a dialog opened from it", () => {
		const { list } = columnsList();
		const dialog = document.createElement("div");
		document.body.append(dialog);

		expect(startsPan(dialog, list)).toBe(false);
		expect(startsPan(null, list)).toBe(false);
	});
});

describe("pannedScrollLeft", () => {
	it("moves the Board with the pointer: dragging left scrolls right", () => {
		expect(
			pannedScrollLeft({ startScrollLeft: 100, startX: 300, x: 250 }),
		).toBe(150);
		expect(
			pannedScrollLeft({ startScrollLeft: 100, startX: 300, x: 340 }),
		).toBe(60);
	});
});

/** Renders the hook on `list` and returns its props, current at each call. */
function panOn(list: HTMLElement, enabled = true) {
	const ref = { current: list };
	const { result } = renderHook(() => useDragToPan(ref, { enabled }));
	return () => result.current;
}

/** A primary mouse button press at `x` on `target`, through the hook's props. */
function press(
	props: ReturnType<typeof useDragToPan>,
	target: Element,
	{
		x = 300,
		pointerType = "mouse" as "mouse" | "touch" | "pen",
		button = 0,
	} = {},
) {
	act(() => {
		props.onPointerDown({
			target,
			clientX: x,
			button,
			pointerType,
			pointerId: 1,
		});
	});
}

const moveTo = (x: number) =>
	act(() => {
		fireEvent.pointerMove(window, { clientX: x, pointerId: 1, buttons: 1 });
	});

const release = (x: number) =>
	act(() => {
		fireEvent.pointerUp(window, { clientX: x, pointerId: 1 });
	});

describe("useDragToPan", () => {
	it("is ready to pan when the list overflows, and pans with a mouse drag", () => {
		const { list, byTestId } = columnsList();
		const props = panOn(list);
		act(() => props().onPointerEnter());
		expect(props()["data-pan"]).toBe("ready");

		press(props(), byTestId("column"), { x: 300 });
		moveTo(250);
		expect(props()["data-pan"]).toBe("panning");
		expect(list.scrollLeft).toBe(50);
		moveTo(180);
		expect(list.scrollLeft).toBe(120);

		release(180);
		expect(props()["data-pan"]).toBe("ready");
		moveTo(100);
		expect(list.scrollLeft).toBe(120);
	});

	it("does nothing when there is nothing to scroll sideways", () => {
		const { list } = columnsList({ scrollWidth: 800, clientWidth: 800 });
		const props = panOn(list);
		act(() => props().onPointerEnter());
		expect(props()["data-pan"]).toBeUndefined();

		press(props(), list);
		moveTo(200);
		expect(props()["data-pan"]).toBeUndefined();
	});

	it("leaves touch, pen and other mouse buttons to the browser", () => {
		const { list } = columnsList();
		const props = panOn(list);

		press(props(), list, { pointerType: "touch" });
		moveTo(200);
		press(props(), list, { pointerType: "pen" });
		moveTo(200);
		press(props(), list, { button: 1 });
		moveTo(200);

		expect(list.scrollLeft).toBe(0);
	});

	it("doesn't pan from a Card or a Column's handle", () => {
		const { list, byTestId } = columnsList();
		const props = panOn(list);

		press(props(), byTestId("card"));
		moveTo(200);
		press(props(), byTestId("handle"));
		moveTo(200);

		expect(list.scrollLeft).toBe(0);
	});

	it("is off where it isn't enabled, as in the phone layout", () => {
		const { list } = columnsList();
		const props = panOn(list, false);
		act(() => props().onPointerEnter());

		press(props(), list);
		moveTo(200);

		expect(props()["data-pan"]).toBeUndefined();
		expect(list.scrollLeft).toBe(0);
	});

	it("swallows the click that ends a pan, but not a plain click", () => {
		const { list, byTestId } = columnsList();
		const props = panOn(list);
		const clicked: string[] = [];
		list.addEventListener("click", () => clicked.push("click"));

		press(props(), list, { x: 300 });
		release(300);
		fireEvent.click(byTestId("card"));
		expect(clicked).toEqual(["click"]);

		press(props(), list, { x: 300 });
		moveTo(200);
		release(200);
		fireEvent.click(byTestId("card"));
		expect(clicked).toEqual(["click"]);
	});

	it("ends a pan whose mouse-up never reached the page", () => {
		const { list } = columnsList();
		const props = panOn(list);

		press(props(), list, { x: 300 });
		moveTo(200);
		expect(list.scrollLeft).toBe(100);
		// Back over the page with the button already up.
		act(() => {
			fireEvent.pointerMove(window, { clientX: 100, pointerId: 1, buttons: 0 });
		});
		moveTo(50);

		expect(list.scrollLeft).toBe(100);
		expect(props()["data-pan"]).toBe("ready");
	});

	it("ends a pan when a context menu or another window takes the mouse", () => {
		const { list } = columnsList();
		const props = panOn(list);

		press(props(), list, { x: 300 });
		moveTo(250);
		act(() => {
			fireEvent.contextMenu(window);
		});
		moveTo(200);
		press(props(), list, { x: 300 });
		moveTo(280);
		act(() => {
			fireEvent.blur(window);
		});
		moveTo(200);

		// 50 from the first pan, then 20 more from the second.
		expect(list.scrollLeft).toBe(70);
	});

	it("leaves text selection alone on a press that doesn't pan", () => {
		const { list } = columnsList();
		const props = panOn(list);

		press(props(), list, { x: 300 });
		const selecting = fireEvent(
			list,
			new Event("selectstart", { bubbles: true, cancelable: true }),
		);
		release(300);

		expect(selecting).toBe(true);
	});

	it("doesn't select text while panning", () => {
		const { list } = columnsList();
		const props = panOn(list);

		press(props(), list, { x: 300 });
		moveTo(200);
		const selecting = fireEvent(
			list,
			new Event("selectstart", { bubbles: true, cancelable: true }),
		);
		release(200);

		expect(selecting).toBe(false);
	});
});
