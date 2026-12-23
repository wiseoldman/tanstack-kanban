import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DescriptionBox } from "./DescriptionBox";
import { descriptionBox, typeDescription } from "./description-testing";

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
		expect(box).toHaveAttribute("aria-placeholder", "Add a description…");
		expect(box.querySelector("[data-placeholder]")).toHaveAttribute(
			"data-placeholder",
			"Add a description…",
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
});
