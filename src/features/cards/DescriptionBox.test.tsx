import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DescriptionBox } from "./DescriptionBox";
import { descriptionBox, typeDescription } from "./description-testing";

const PLACEHOLDER = "Add a description, or type / for formats…";

afterEach(() => vi.restoreAllMocks());

/** In a parent that keeps its text, between two other things to focus. */
function Box({
	markdown,
	onChange,
	onBlur,
}: {
	markdown: string;
	onChange: (now: string) => void;
	onBlur: () => void;
}) {
	const [value, setValue] = useState(markdown);
	const [given, setGiven] = useState(markdown);
	if (given !== markdown) {
		setGiven(markdown);
		setValue(markdown);
	}
	return (
		<>
			<button type="button">Before</button>
			<DescriptionBox
				label="Description"
				value={value}
				onChange={(now) => {
					onChange(now);
					setValue(now);
				}}
				onBlur={onBlur}
			/>
			<button type="button">After</button>
		</>
	);
}

function renderBox(markdown = "") {
	const heard = { onChange: vi.fn(), onBlur: vi.fn() };
	const { rerender } = render(<Box markdown={markdown} {...heard} />);
	return {
		...heard,
		user: userEvent.setup(),
		arrives: (now: string) => rerender(<Box markdown={now} {...heard} />),
	};
}

/** Moves the text cursor, as a click in the text does. */
function putCaret(node: Node | null | undefined, offset: number) {
	act(() => {
		document.getSelection()?.collapse(node ?? null, offset);
		document.dispatchEvent(new Event("selectionchange"));
	});
}

/** Pastes into the editor, as a browser does: what was copied, in each type. */
function paste(box: HTMLElement, copied: Record<string, string>) {
	fireEvent.paste(box, {
		clipboardData: {
			types: Object.keys(copied),
			files: [],
			items: [],
			getData: (type: string) => copied[type] ?? "",
		},
	});
}

describe("DescriptionBox", () => {
	it("has the text to read while the editor loads", async () => {
		renderBox("Front and back.\nUse the fork.");

		expect(screen.getByText(/Front and back/)).toBeInTheDocument();
		expect(await descriptionBox()).toHaveTextContent(
			"Front and back.Use the fork.",
		);
	});

	it("is a multi-line text box that says what it is for", async () => {
		renderBox();

		const box = await descriptionBox();
		expect(box).toHaveAttribute("aria-multiline", "true");
		expect(box).toHaveAttribute("aria-placeholder", PLACEHOLDER);
		expect(box.querySelector("[data-placeholder]")).toHaveAttribute(
			"data-placeholder",
			PLACEHOLDER,
		);
	});

	it("shows the text formatted", async () => {
		renderBox("## Tools\n\n- **Fork**\n- Spade");

		await descriptionBox();
		expect(
			screen.getByRole("heading", { level: 2, name: "Tools" }),
		).toBeInTheDocument();
		expect(screen.getAllByRole("listitem")).toHaveLength(2);
		expect(screen.getByText("Fork").tagName).toBe("STRONG");
	});

	it("gives Markdown as the User types", async () => {
		const { onChange, user } = renderBox("Front");

		await typeDescription(user, " and back");

		expect(onChange).toHaveBeenLastCalledWith("Front and back");
	});

	it("gives the text back as it was once the change is undone, even where it would write it differently", async () => {
		const saved = "* Peas\n* Beans\n\n\n\nSoon.";
		const { onChange, user } = renderBox(saved);

		await typeDescription(user, "!");
		expect(onChange).toHaveBeenLastCalledWith("- Peas\n- Beans\n\n\n\nSoon.!");
		await user.keyboard("{Control>}z{/Control}");

		expect(onChange).toHaveBeenLastCalledWith(saved);
	});

	it("shows text from outside, without calling that a change", async () => {
		const { onChange, arrives, user } = renderBox("Front.");
		await descriptionBox();

		arrives("# Back");
		expect(
			await screen.findByRole("heading", { name: "Back" }),
		).toBeInTheDocument();
		await user.click(await descriptionBox());
		await user.tab();

		expect(onChange).not.toHaveBeenCalled();
	});

	it.each(["Plain.", "- Peas\n- Beans", "```\ndig()\n```"])(
		"is entered and left with Tab: %j",
		async (markdown) => {
			const { onChange, onBlur, user } = renderBox(markdown);
			const box = await descriptionBox();

			await user.click(screen.getByRole("button", { name: "Before" }));
			await user.tab();
			expect(box).toHaveFocus();
			await user.tab();
			expect(screen.getByRole("button", { name: "After" })).toHaveFocus();
			await user.tab({ shift: true });
			await user.tab({ shift: true });
			expect(screen.getByRole("button", { name: "Before" })).toHaveFocus();

			expect(onBlur).toHaveBeenCalledTimes(2);
			expect(onChange).not.toHaveBeenCalled();
		},
	);

	it("opens a link in a new tab that can't reach this one", async () => {
		const open = vi.spyOn(window, "open").mockReturnValue(null);
		const { user } = renderBox("See [the plan](https://example.com/plan).");
		await descriptionBox();

		await user.click(screen.getByRole("link", { name: "the plan" }));

		expect(open).toHaveBeenCalledExactlyOnceWith(
			"https://example.com/plan",
			"_blank",
			"noopener,noreferrer",
		);
	});

	it("reads pasted text as Markdown", async () => {
		const { onChange } = renderBox();

		paste(await descriptionBox(), {
			"text/plain": "# Tools\n\n- Fork\n- Spade",
		});

		expect(
			await screen.findByRole("heading", { name: "Tools" }),
		).toBeInTheDocument();
		expect(onChange).toHaveBeenLastCalledWith("# Tools\n\n- Fork\n- Spade");
	});

	it("reads Markdown pasted from VS Code as Markdown, not as code", async () => {
		const { onChange } = renderBox();

		paste(await descriptionBox(), {
			"text/plain": "**Fork**",
			"text/html": "<div><span>**Fork**</span></div>",
			"vscode-editor-data": '{"version":1,"mode":"markdown"}',
		});

		expect(onChange).toHaveBeenLastCalledWith("**Fork**");
		expect(screen.getByText("Fork").tagName).toBe("STRONG");
	});

	it("keeps pasted HTML from running anything", async () => {
		const { onChange } = renderBox();
		const box = await descriptionBox();

		paste(box, {
			"text/plain": "Prize",
			"text/html":
				'<p onclick="steal()"><a href="javascript:steal()">Prize</a>' +
				'<img src="x" onerror="steal()"><script>steal()</script>' +
				'<iframe src="https://example.com"></iframe></p>',
		});

		expect(box).toHaveTextContent("Prize");
		expect(screen.queryByRole("link")).not.toBeInTheDocument();
		expect(box.innerHTML).not.toMatch(/steal|<script|<iframe|onerror/);
		expect(onChange).toHaveBeenLastCalledWith("Prize");
	});

	it("doesn't make a link of a pasted javascript: address", async () => {
		renderBox();
		const box = await descriptionBox();

		paste(box, { "text/plain": "[Prize](javascript:steal())" });

		expect(box).toHaveTextContent("[Prize](javascript:steal())");
		expect(screen.queryByRole("link")).not.toBeInTheDocument();
	});

	it("says how much too long the text is, and keeps all of it", async () => {
		const { onChange, user } = renderBox("a".repeat(10_000));
		const box = await descriptionBox();
		expect(screen.queryByRole("alert")).not.toBeInTheDocument();

		await typeDescription(user, "bc");

		expect(screen.getByRole("alert")).toHaveTextContent(
			"2 characters too long",
		);
		expect(box).toBeInvalid();
		expect(box).toHaveAccessibleDescription(/2 characters too long/);
		expect(onChange.mock.lastCall?.[0]).toHaveLength(10_002);
	});

	describe("the / menu", () => {
		const menu = () => screen.queryByRole("listbox", { name: "Formats" });
		const noMatch = () =>
			screen.queryByText("No matching format", { ignore: "[role=status]" });
		const options = () =>
			screen.queryAllByRole("option").map((option) => option.textContent);
		const selected = () =>
			screen.getByRole("option", { selected: true }).textContent;

		it("opens at the start of a line with every format, and says so", async () => {
			const { user } = renderBox();
			const box = await descriptionBox();
			expect(menu()).not.toBeInTheDocument();

			await typeDescription(user, "/");

			expect(options()).toEqual([
				"Heading 1",
				"Heading 2",
				"Heading 3",
				"Bullet list",
				"Ordered list",
				"Blockquote",
				"Code block",
			]);
			expect(screen.getByRole("status")).toHaveTextContent(
				"Format menu open, 7 formats",
			);
			expect(box).toHaveFocus();
			expect(box).toHaveAttribute("aria-controls", menu()?.id);
			expect(box).toHaveAttribute(
				"aria-activedescendant",
				screen.getByRole("option", { name: "Heading 1" }).id,
			);
		});

		it.each([
			["Heading 1", "# Beds"],
			["Heading 2", "## Beds"],
			["Heading 3", "### Beds"],
			["Bullet list", "- Beds"],
			["Ordered list", "1. Beds"],
			["Blockquote", "> Beds"],
			["Code block", "```\nBeds\n```"],
		])("makes the line a %s with a click", async (format, markdown) => {
			const { onBlur, onChange, user } = renderBox();
			await typeDescription(user, "/");

			await user.click(screen.getByRole("option", { name: format }));
			expect(menu()).not.toBeInTheDocument();
			expect(await descriptionBox()).toHaveFocus();
			await user.keyboard("Beds");

			expect(onChange).toHaveBeenLastCalledWith(markdown);
			expect(onBlur).not.toHaveBeenCalled();
		});

		it("moves with Up and Down, around the ends, and picks with Enter", async () => {
			const { onChange, user } = renderBox();
			const box = await descriptionBox();
			await typeDescription(user, "/");
			expect(selected()).toBe("Heading 1");

			await user.keyboard("{ArrowUp}");
			expect(selected()).toBe("Code block");
			await user.keyboard("{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}");
			expect(selected()).toBe("Bullet list");
			expect(box).toHaveAttribute(
				"aria-activedescendant",
				screen.getByRole("option", { name: "Bullet list" }).id,
			);
			await user.keyboard("{Enter}Fork");

			expect(onChange).toHaveBeenLastCalledWith("- Fork");
			expect(box).not.toHaveAttribute("aria-activedescendant");
		});

		it.each([
			["head", ["Heading 1", "Heading 2", "Heading 3"]],
			["LIST", ["Bullet list", "Ordered list"]],
			["heading 2", ["Heading 2"]],
			["codeb", ["Code block"]],
		])("filters by what is typed on: /%s", async (query, left) => {
			const { onChange, user } = renderBox();
			await typeDescription(user, `/{ArrowDown}${query}`);

			expect(options()).toEqual(left);
			expect(selected()).toBe(left[0]);
			expect(screen.getByRole("status")).toHaveTextContent(
				left.length === 1 ? "1 format" : `${left.length} formats`,
			);
			await user.keyboard("{Enter}Fork");
			expect(onChange.mock.lastCall?.[0]).not.toContain("/");
		});

		it("says that nothing matches, and then Enter is a new line", async () => {
			const { onChange, user } = renderBox();
			await typeDescription(user, "/etc");

			expect(menu()).not.toBeInTheDocument();
			expect(noMatch()).toBeVisible();
			expect(screen.getByRole("status")).toHaveTextContent(
				"No matching format",
			);
			await user.keyboard("{Enter}Soon");

			expect(noMatch()).not.toBeInTheDocument();
			expect(onChange).toHaveBeenLastCalledWith("/etc\n\nSoon");
		});

		it.each(["/etc/hosts", "/etc is", "/ head"])(
			"is gone once the line can't be a format: %s",
			async (text) => {
				const { onChange, user } = renderBox();
				await typeDescription(user, text);

				expect(menu()).not.toBeInTheDocument();
				expect(noMatch()).not.toBeInTheDocument();
				expect(onChange).toHaveBeenLastCalledWith(text);
			},
		);

		it("closes with Escape, which leaves the text", async () => {
			const { onChange, user } = renderBox();
			await typeDescription(user, "/he{Escape}");

			expect(menu()).not.toBeInTheDocument();
			await user.keyboard("ad");
			expect(menu()).not.toBeInTheDocument();
			expect(onChange).toHaveBeenLastCalledWith("/head");
		});

		it("closes when the User leaves the editor with Tab", async () => {
			const { onBlur, user } = renderBox();
			await typeDescription(user, "/");
			await user.tab();

			expect(screen.getByRole("button", { name: "After" })).toHaveFocus();
			expect(menu()).not.toBeInTheDocument();
			expect(onBlur).toHaveBeenCalledOnce();
		});

		it.each([
			["mid-line", "Front ", "/"],
			["after formatted text", "Front **and**", "/"],
			["in a code block", "```\ndig()\n```", "{Enter}/"],
		])("doesn't open %s", async (_where, markdown, keys) => {
			const { onChange, user } = renderBox(markdown);
			await typeDescription(user, keys);

			expect(menu()).not.toBeInTheDocument();
			expect(onChange.mock.lastCall?.[0]).toContain("/");
		});

		it("doesn't open for a / that was there already, or was pasted", async () => {
			const { user } = renderBox("/head");
			const box = await descriptionBox();
			await user.click(box);
			putCaret(screen.getByText("/head").firstChild, 3);
			expect(menu()).not.toBeInTheDocument();
			await typeDescription(user, "{Enter}");
			paste(box, { "text/plain": "/list" });

			expect(box).toHaveTextContent("/head/list");
			expect(menu()).not.toBeInTheDocument();
		});

		it("formats only its own line of a paragraph", async () => {
			const { onChange, user } = renderBox("Front");
			await typeDescription(user, "{Shift>}{Enter}{/Shift}/h");
			await user.keyboard("{Enter}Beds");

			expect(onChange).toHaveBeenLastCalledWith("Front\n\n# Beds");
		});

		it("leaves the lines above and below it, and the text after it, as they are", async () => {
			const { onChange, user } = renderBox("Front\nBeds\nBack");
			await user.click(await descriptionBox());
			putCaret(screen.getByText(/Beds/).childNodes[2], 0);
			await user.keyboard("/quote{Enter}");

			expect(onChange).toHaveBeenLastCalledWith("Front\n\n> Beds\n\nBack");
		});

		it.each([
			["- Fork", "{Enter}/heading 1{Enter}Beds", "- Fork\n\n# Beds"],
			["- Fork", "{Enter}/quote{Enter}Beds", "- Fork\n\n> Beds"],
			["- Fork", "{Enter}/bullet{Enter}Spade", "- Fork\n- Spade"],
			["- Fork", "{Enter}/ordered{Enter}Dig", "- Fork\n\n1. Dig"],
			["- Fork", "{Enter}/code{Enter}dig()", "- Fork\n\n```\ndig()\n```"],
			["> - Fork", "{Enter}/quote{Enter}Beds", "> - Fork\n>\n> Beds"],
			["> Fork", "{Enter}/quote{Enter}Spade", "> Fork\n>\n> Spade"],
		])("in %j, %j", async (markdown, keys, result) => {
			const { onChange, user } = renderBox(markdown);
			await typeDescription(user, keys);

			expect(onChange).toHaveBeenLastCalledWith(result);
		});

		it.each([
			["/bullet", "- Tools\n  1. Fork\n- Beds"],
			["/ordered", "- Tools\n  1. Fork\n  2. Beds"],
			["/heading 1", "- Tools\n  1. Fork\n\n# Beds"],
		])("in a list inside a list, %s", async (query, result) => {
			const { onChange, user } = renderBox("- Tools\n  1. Fork");
			await user.click(await descriptionBox());
			putCaret(screen.getByText("Fork").firstChild, 4);
			await user.keyboard(`{Enter}${query}{Enter}Beds`);

			expect(onChange).toHaveBeenLastCalledWith(result);
		});

		it("formats an empty line between two others, not the next one", async () => {
			const { onChange, user } = renderBox("Front\nBack");
			await user.click(await descriptionBox());
			putCaret(screen.getByText(/Front/).firstChild, 5);
			await user.keyboard("{Shift>}{Enter}{/Shift}/quote{Enter}Beds");

			expect(onChange).toHaveBeenLastCalledWith("Front\n\n> Beds\n\nBack");
		});

		it("is undone in one step", async () => {
			const { onChange, user } = renderBox("Front");
			await typeDescription(user, "{Enter}/quote{Enter}");
			await user.keyboard("{Control>}z{/Control}");

			expect(onChange.mock.lastCall?.[0]).not.toContain(">");
			expect(menu()).not.toBeInTheDocument();
		});
	});
});
