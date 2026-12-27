import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { DescriptionBox } from "./DescriptionBox";
import { DescriptionText } from "./DescriptionText";
import { descriptionBox } from "./description-testing";

/** What the text looks like is up to its elements: the editor's own extras go. */
function elements(root: Element): string {
	const copy = root.cloneNode(true) as Element;
	for (const el of copy.querySelectorAll("*")) {
		const kept = ["href", "rel", "start", "target", "title"].map(
			(name) => [name, el.getAttribute(name)] as const,
		);
		for (const { name } of [...el.attributes]) el.removeAttribute(name);
		// The same order in both.
		for (const [name, value] of kept) {
			if (value !== null && !(name === "start" && value === "1")) {
				el.setAttribute(name, value);
			}
		}
	}
	return copy.innerHTML;
}

/** The posted text, once it is formatted. */
async function posted(markdown: string): Promise<HTMLElement> {
	const { container } = render(<DescriptionText markdown={markdown} />);
	await waitFor(() =>
		expect(container.querySelector("[aria-busy]")).toBeNull(),
	);
	return container.firstElementChild as HTMLElement;
}

describe("DescriptionText", () => {
	it.each([
		["a paragraph", "Front and back."],
		["lines", "Front\nand back.\n\nThen rest."],
		["blank lines", "Front\n\n\n\n\nback"],
		["heading 1", "# Tools"],
		["heading 2", "## Tools"],
		["heading 3", "### Tools"],
		["a bullet list", "- Fork\n- Spade\n  - Small"],
		["an ordered list", "1. Dig\n2. Rake"],
		["an ordered list from 7", "7. Dig\n8. Rake"],
		["an empty item", "- Fork\n-"],
		["a blockquote", "> Mind the roots\n>\n> - All"],
		["a code block", "```js\ndig();\n\n  rake()\n```"],
		["a code block that ends in a blank line", "```\ndig()\n\n```"],
		["an empty code block", "Run\n\n```\n\n```"],
		["bold", "Use the **fork**."],
		["italic", "Use the *fork*."],
		["strikethrough", "Use the ~~fork~~."],
		["inline code", "Run `dig()`."],
		["a link", 'See [the plan](https://example.com/a "Plan").'],
		["a bare link", "See https://example.com/a now"],
		["a mail link", "[Ask](mailto:ada@example.test)"],
		["formats in formats", "**a *b* `c`** and [d **e**](https://example.com)"],
		["HTML", '<b onclick="x()">bold</b> <!-- x --> &lt; <script>x()</script>'],
		["other Markdown", "#### Deep\n\n![x](y)\n\n- [ ] Task\n\n| a |\n| - |"],
		["other links", "[x](javascript:alert(1)) [y](/boards) <https://a.b>"],
	])("looks as in the box: %s", async (_, markdown) => {
		const box = render(
			<DescriptionBox
				label="Description"
				value={markdown}
				onChange={() => {}}
			/>,
		);
		const typed = elements(await descriptionBox());
		box.unmount();

		expect(elements(await posted(markdown))).toBe(typed);
	});

	it("shows HTML, and Markdown without a format, as typed", async () => {
		const text = '<img src=x onerror="x()"> <b>no</b> ![a](b) #### c';
		const shown = await posted(text);

		expect(shown).toHaveTextContent(text);
		expect(shown.querySelector("img, b")).toBeNull();
	});

	it("opens links in a new tab, without giving it access to this one", async () => {
		await posted("[Plan](https://example.com) [Mail](mailto:a@example.test)");

		for (const link of screen.getAllByRole("link")) {
			expect(link).toHaveAttribute("target", "_blank");
			expect(link.getAttribute("rel")).toContain("noopener");
		}
		expect(screen.getAllByRole("link")).toHaveLength(2);
	});

	it.each([
		"[x](javascript:alert(1))",
		"[x](data:text/html,x)",
		"[x](//example.com)",
		"[x](ftp://example.com)",
	])("leaves other links as text: %s", async (markdown) => {
		expect(await posted(markdown)).toHaveTextContent(markdown);
		expect(screen.queryByRole("link")).toBeNull();
	});

	it("shows the Markdown while the formats load, and starts no editor", async () => {
		const { container } = render(<DescriptionText markdown="**Fork**" />);
		expect(container).toHaveTextContent("Fork");

		await waitFor(() =>
			expect(screen.getByText("Fork").tagName).toBe("STRONG"),
		);
		expect(container.querySelector("[contenteditable]")).toBeNull();
	});

	it("shows text nested beyond reason as typed", async () => {
		const deep = `${">".repeat(4000)} x`;

		expect(await posted(deep)).toHaveTextContent(deep);
	});
});
