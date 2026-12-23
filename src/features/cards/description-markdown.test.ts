import type { JSONContent } from "@tiptap/react";
import { describe, expect, it } from "vitest";

import { parseDescription, serializeDescription } from "./description-markdown";

const roundTrip = (markdown: string) =>
	serializeDescription(parseDescription(markdown));

/** What the User reads in the editor: one line per block or line break. */
function shown(node: JSONContent): string {
	if (node.type === "text") return node.text ?? "";
	if (node.type === "hardBreak") return "\n";
	const inline = ["paragraph", "heading", "codeBlock"].includes(
		node.type ?? "",
	);
	return (node.content ?? []).map(shown).join(inline ? "" : "\n");
}
const read = (markdown: string) => shown(parseDescription(markdown));

/** The first block's type, and its first text's marks. */
function format(markdown: string) {
	const block = parseDescription(markdown).content?.[0];
	return {
		type: block?.type,
		marks: block?.content?.[0]?.marks?.map((mark) => mark.type) ?? [],
	};
}

const paragraph = (...content: JSONContent[]): JSONContent => ({
	type: "doc",
	content: [{ type: "paragraph", content }],
});
const text = (value: string, ...marks: string[]): JSONContent => ({
	type: "text",
	text: value,
	...(marks.length > 0 && { marks: marks.map((type) => ({ type })) }),
});

describe("Markdown the editor has a format for", () => {
	it.each([
		["# Plan", "heading", "Plan"],
		["## Plan", "heading", "Plan"],
		["### Plan", "heading", "Plan"],
		["- one\n- two\n  - deeper", "bulletList", "one\ntwo\ndeeper"],
		["1. one\n2. two\n   - deeper", "orderedList", "one\ntwo\ndeeper"],
		["7. seven\n8. eight", "orderedList", "seven\neight"],
		["> quoted\n> twice", "blockquote", "quoted\ntwice"],
		["```ts\nconst a = 1;\n\nb();\n```", "codeBlock", "const a = 1;\n\nb();"],
	])("%j is formatted and stays the same", (markdown, type, visible) => {
		expect(format(markdown).type).toBe(type);
		expect(read(markdown)).toBe(visible);
		expect(roundTrip(markdown)).toBe(markdown);
	});

	it.each([
		["**bold**", "bold", "bold"],
		["*italic*", "italic", "italic"],
		["~~gone~~", "strike", "gone"],
		["`a_b*c`", "code", "a_b*c"],
		["[docs](https://example.com/a_b)", "link", "docs"],
		['[docs](https://example.com "The docs")', "link", "docs"],
		["https://example.com/a_b_c", "link", "https://example.com/a_b_c"],
	])("%j is formatted and stays the same", (markdown, mark, visible) => {
		expect(format(markdown).marks).toEqual([mark]);
		expect(read(markdown)).toBe(visible);
		expect(roundTrip(markdown)).toBe(markdown);
	});

	it.each([
		"Steps:\n  ```\n  npm i\n  ```\nDone",
		"- Run:\n   ```\n   npm i\n   ```",
		"> Run:\n>  ```\n>  npm i\n>  ```",
		"  ~~~\nnpm i",
	])("keeps the code between indented fences: %j", (markdown) => {
		expect(read(markdown)).toContain("npm i");
		expect(roundTrip(markdown)).toContain("npm i");
		expect(roundTrip(markdown)).toContain("```");
	});

	it.each([
		"10. ten\n9. nine\n8. eight",
		"5. five\n3. three",
		"[](https://example.com)",
	])(
		"keeps what the format would hide, by leaving it as text: %j",
		(markdown) => {
			expect(read(markdown)).toBe(markdown);
			expect(read(roundTrip(markdown))).toBe(markdown);
		},
	);

	it("keeps formats next to each other and inside each other", () => {
		const markdown = [
			"# Plan **now**",
			"Dig *both* beds,\nthen ~~rest~~ **sow _all_ peas**.",
			"- [seeds](https://example.com)\n- `fork`",
			"> - quoted list",
			"```\n# not a heading\n```",
			"Done.",
		].join("\n\n");

		expect(roundTrip(markdown)).toBe(markdown);
	});

	it("keeps formats that touch or overlap, which Markdown mixes up", () => {
		const doc = paragraph(
			text("Note:", "bold"),
			text("dig"),
			text("(deep)", "bold"),
			text("now", "italic"),
			{ type: "hardBreak" },
			text("both", "italic", "bold"),
			text(" beds and ", "bold"),
			text("peas", "italic", "bold"),
			{ type: "hardBreak" },
			text("`a` \\", "code"),
			text(" or "),
			text("b*", "code", "bold"),
		);

		expect(parseDescription(serializeDescription(doc))).toEqual(doc);
	});

	it("keeps an indented line under a list out of the list", () => {
		const doc = parseDescription("- one\n\nunder");
		const under = doc.content?.at(-1)?.content?.[0];
		if (under) under.text = "    under";

		expect(parseDescription(serializeDescription(doc))).toEqual(doc);
	});

	it("keeps a code block that contains a fence", () => {
		const doc: JSONContent = {
			type: "doc",
			content: [
				{
					type: "codeBlock",
					attrs: { language: null },
					content: [text("```\ninside\n```")],
				},
			],
		};

		expect(read(serializeDescription(doc))).toBe("```\ninside\n```");
	});
});

describe("text that isn't formatted", () => {
	it.each([
		["single line breaks", "Front bed\nBack bed\n\nThen water."],
		["blank lines", "Front bed\n\n\n\nBack bed"],
		["indented lines", "Beds:\n    front\n  back"],
		["HTML-like text", "use <div> here, <b>not</b> <br/> or a < b && c > d"],
		["a block of HTML", '<div class="a_b">\n<p>Hi</p>\n</div>'],
		["an HTML comment", "before <!-- hidden --> after"],
		["entities", "&lt;div&gt; &amp; &nbsp;"],
		["a table", "| a | b |\n| --- | :-: |\n| 1 | x \\| y |"],
		["an image", "See ![the *bed*](https://example.com/bed_1.png) here"],
		["a deeper heading", "#### Plan"],
		["a hashtag", "#garden"],
		["a line", "above\n\n---\n\nbelow"],
		["an underlined title", "Plan\n===\nPlan\n---"],
		["a reference", "[a]: https://example.com\n\n[a] and [b][a]"],
		["a Windows path", "\\\\server\\share\\new and C:\\temp\\\nnext"],
		["a DOS prompt", "C:\\> dir"],
		["sums", "2 * 3 * 4, a_b_c, ~5 or ~6"],
		["an address in brackets", "Ann <ann@example.com>"],
	])("%s stays as it was typed", (_, markdown) => {
		expect(read(markdown).replaceAll(/\n+/g, "\n")).toBe(
			markdown.replaceAll(/\n+/g, "\n"),
		);
		expect(roundTrip(markdown)).toBe(markdown);
	});

	it("keeps a task list, as a list with its boxes as text", () => {
		const markdown = "- [ ] dig\n- [x] sow\n- water";

		expect(read(markdown)).toBe("[ ] dig\n[x] sow\nwater");
		expect(roundTrip(markdown)).toBe(markdown);
	});

	it.each([
		"*not italic*",
		"**not bold**",
		"_not italic_ and __init__",
		"`not code`",
		"~~not struck~~",
		"[not a link](mailto:ann)",
		"- not a list",
		"+ not a list",
		"* not a list",
		"12. not a list",
		"1) not a list",
		"# not a heading",
		"> not a quote",
		"```",
		"~~~",
		"back\\slash \\* \\\\* \\",
		"\\- \\# 1\\. x",
		"<b>*x*</b>",
	])("%j typed as plain text is still that text after saving", (typed) => {
		const doc = paragraph(
			text("start"),
			{ type: "hardBreak" },
			text(typed),
			{ type: "hardBreak" },
			text("end"),
		);

		expect(parseDescription(serializeDescription(doc))).toEqual(doc);
		expect(
			parseDescription(serializeDescription(paragraph(text(typed)))),
		).toEqual(paragraph(text(typed)));
	});

	it("keeps special characters next to formatted text", () => {
		const doc = paragraph(
			text("a*\\"),
			text("bold_", "bold"),
			text("_b!"),
			text("code", "code"),
		);

		expect(parseDescription(serializeDescription(doc))).toEqual(doc);
	});
});

describe("links", () => {
	it.each([
		"[x](javascript:alert(1))",
		"[x](data:text/html,hi)",
		"[x](/boards)",
		"[x](ftp://example.com)",
		"ftp://example.com/x",
	])("%j is only text", (markdown) => {
		expect(format(markdown).marks).toEqual([]);
		expect(read(markdown)).toBe(markdown);
		expect(read(roundTrip(markdown))).toBe(markdown);
	});

	it("keeps a link whose address has brackets or spaces", () => {
		const doc = paragraph({
			type: "text",
			text: "wiki [1]",
			marks: [
				{
					type: "link",
					attrs: { href: "https://example.com/a_(b)_c)", title: null },
				},
			],
		});

		expect(parseDescription(serializeDescription(doc))).toEqual(doc);
	});

	it("links an address at the end of a sentence without its full stop", () => {
		const markdown = "See https://example.com/a_b.";

		expect(read(markdown)).toBe(markdown);
		expect(roundTrip(markdown)).toBe(markdown);
	});
});

it("reads thousands of quotes in quotes as text", () => {
	const markdown = ">".repeat(10_000);

	expect(read(markdown)).toBe(markdown);
});

it("reads and writes an empty description", () => {
	expect(read("")).toBe("");
	expect(roundTrip("")).toBe("");
	expect(serializeDescription(paragraph())).toBe("");
});
