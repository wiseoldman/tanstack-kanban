import { act, render, screen, waitFor } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import "./description-testing";

// What a description and a comment show until their code has loaded, and when
// it can't be. Each test starts with nothing loaded, as a new page does.

const FORMATS = "./FormattedText";
const EDITOR = "./DescriptionEditor";
const PLACEHOLDER = "Add a description, or type / for formats…";

beforeEach(() => {
	vi.resetModules();
});
afterEach(() => {
	vi.doUnmock(FORMATS);
	vi.doUnmock(EDITOR);
	vi.restoreAllMocks();
});

const newText = () => import("./DescriptionText");
const newBox = () => import("./DescriptionBox");

/** Makes a file load only once it is let go, or fail when that is. */
function hold(file: string) {
	let settle = (_loads: boolean) => {};
	const held = new Promise<boolean>((resolve) => {
		settle = resolve;
	});
	vi.doMock(file, async (importOriginal) => {
		if (!(await held)) throw new Error("offline");
		return importOriginal();
	});
	return (loads: boolean) => act(async () => settle(loads));
}

const skeleton = () => document.querySelector("[data-slot=skeleton]");

describe("DescriptionText", () => {
	it("shows a placeholder until the formats have loaded, not the Markdown", async () => {
		const settle = hold(FORMATS);
		const { DescriptionText } = await newText();
		const { container } = render(
			<DescriptionText markdown="Use the **fork**" />,
		);

		expect(skeleton()).toBeInTheDocument();
		expect(container).not.toHaveTextContent("fork");
		await settle(true);

		expect((await screen.findByText("fork")).tagName).toBe("STRONG");
		expect(skeleton()).not.toBeInTheDocument();
	});

	it("is formatted from the start when the formats were loaded before", async () => {
		const { DescriptionText, loadFormats } = await newText();
		await loadFormats();
		render(<DescriptionText markdown="Use the **fork**" />);

		expect(screen.getByText("fork").tagName).toBe("STRONG");
	});

	it("shows the Markdown when the formats can't load", async () => {
		const settle = hold(FORMATS);
		const { DescriptionText } = await newText();
		render(<DescriptionText markdown="Use the **fork**" />);
		await settle(false);

		expect(await screen.findByText("Use the **fork**")).toBeVisible();
		expect(skeleton()).not.toBeInTheDocument();
	});

	/** The server's HTML of a text, and a page that has loaded nothing yet. */
	async function sentPage(markdown: string) {
		const server = await newText();
		await server.loadFormats();
		const container = document.body.appendChild(document.createElement("div"));
		container.innerHTML = renderToString(
			<server.DescriptionText markdown={markdown} />,
		);
		vi.resetModules();
		return container;
	}

	it.each([
		["once the formats have loaded", true],
		["when they can't load", false],
	])("keeps the server's formatted text, also %s", async (_when, loads) => {
		const error = vi.spyOn(console, "error");
		const container = await sentPage("Use the **fork**");
		const sent = container.innerHTML;
		expect(sent).toContain("<strong>fork</strong>");

		const settle = hold(FORMATS);
		const { DescriptionText } = await newText();
		render(<DescriptionText markdown="Use the **fork**" />, {
			container,
			hydrate: true,
		});
		expect(container.innerHTML).toBe(sent);
		await settle(loads);
		await act(() => new Promise((done) => setTimeout(done, 20)));

		expect(container.innerHTML).toBe(sent);
		expect(error).not.toHaveBeenCalled();
	});

	it("doesn't keep the server's text once there is another", async () => {
		const container = await sentPage("Use the **fork**");
		const settle = hold(FORMATS);
		const { DescriptionText } = await newText();
		const { rerender } = render(
			<DescriptionText markdown="Use the **fork**" />,
			{ container, hydrate: true },
		);

		rerender(<DescriptionText markdown="Use the **spade**" />);
		expect(container).not.toHaveTextContent("fork");
		// Changed back: what the server sent is gone from the page by now.
		rerender(<DescriptionText markdown="Use the **fork**" />);
		expect(skeleton()).toBeInTheDocument();
		rerender(<DescriptionText markdown="Use the **spade**" />);
		await settle(true);

		expect((await screen.findByText("spade")).tagName).toBe("STRONG");
	});
});

describe("DescriptionBox", () => {
	async function renderBox(value: string) {
		const { DescriptionBox } = await newBox();
		return render(
			<DescriptionBox label="Description" value={value} onChange={() => {}} />,
		);
	}
	const box = () => screen.queryByRole("textbox", { name: "Description" });

	it("has a placeholder until the formats load, then the formatted text until the editor does", async () => {
		const settleFormats = hold(FORMATS);
		const settleEditor = hold(EDITOR);
		const { container } = await renderBox("Use the **fork**");
		expect(skeleton()).toBeInTheDocument();
		expect(container).not.toHaveTextContent("fork");

		await settleFormats(true);
		expect((await screen.findByText("fork")).tagName).toBe("STRONG");
		expect(box()).not.toBeInTheDocument();

		await settleEditor(true);
		await waitFor(() => expect(box()).toBeInTheDocument());
		expect(screen.getByText("fork").tagName).toBe("STRONG");
	});

	it("says what goes in it while the editor loads, when it is empty", async () => {
		const settle = hold(EDITOR);
		await renderBox("");

		expect(screen.getByText(PLACEHOLDER)).toBeVisible();
		await settle(true);
		await waitFor(() => expect(box()).toBeInTheDocument());
	});

	it("is a plain text box with the Markdown when the editor can't load", async () => {
		const settle = hold(EDITOR);
		await renderBox("Use the **fork**");
		await settle(false);

		await waitFor(() => expect(box()).toHaveValue("Use the **fork**"));
		expect(box()?.tagName).toBe("TEXTAREA");
	});

	it("tries again when loading the editor ahead failed", async () => {
		const settle = hold(EDITOR);
		const { loadEditor } = await newBox();
		const ahead = loadEditor();
		await settle(false);
		await ahead;
		// The connection is back.
		vi.doUnmock(EDITOR);

		await renderBox("Use the **fork**");
		expect((await screen.findByText("fork")).tagName).toBe("STRONG");
		await waitFor(() =>
			expect(box()).toHaveAttribute("contenteditable", "true"),
		);
	});
});
