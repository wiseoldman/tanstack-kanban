import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { NewBoardDialog } from "./NewBoardDialog";

// Radix's Switch measures itself, which jsdom can't do.
beforeAll(() => {
	vi.stubGlobal(
		"ResizeObserver",
		class {
			observe() {}
			unobserve() {}
			disconnect() {}
		},
	);
});

const templates = [
	{ id: "basic", name: "Basic", summary: "3 columns · no labels" },
	{ id: "software", name: "Software", summary: "5 columns · 3 labels" },
];

async function openDialog() {
	await userEvent.click(screen.getByRole("button", { name: "New" }));
	return screen.getByRole("dialog", { name: "New board" });
}

describe("NewBoardDialog", () => {
	it("asks for a name, creates the Board with it, and closes", async () => {
		const onCreate = vi.fn(async () => {});
		render(<NewBoardDialog onCreate={onCreate} />);

		await openDialog();
		await userEvent.type(screen.getByLabelText("Name"), "  Garden  {Enter}");

		expect(onCreate).toHaveBeenCalledExactlyOnceWith("Garden");
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
	});

	it("can't create a Board without a name", async () => {
		const onCreate = vi.fn(async () => {});
		render(<NewBoardDialog onCreate={onCreate} />);

		await openDialog();
		const create = screen.getByRole("button", { name: "Create" });
		expect(create).toBeDisabled();
		await userEvent.type(screen.getByLabelText("Name"), "   ");
		expect(create).toBeDisabled();

		await userEvent.type(screen.getByLabelText("Name"), "{Enter}");
		expect(onCreate).not.toHaveBeenCalled();
	});

	it("takes a name of at most 40 characters", async () => {
		const onCreate = vi.fn(async () => {});
		render(<NewBoardDialog onCreate={onCreate} />);

		await openDialog();
		await userEvent.type(screen.getByLabelText("Name"), "x".repeat(45));
		await userEvent.type(screen.getByLabelText("Name"), "{Enter}");

		expect(onCreate).toHaveBeenCalledExactlyOnceWith("x".repeat(40));
	});

	it("starts empty when opened again", async () => {
		render(<NewBoardDialog onCreate={async () => {}} />);

		await openDialog();
		await userEvent.type(screen.getByLabelText("Name"), "Garden{Enter}");
		await openDialog();

		expect(screen.getByLabelText("Name")).toHaveValue("");
	});

	it("starts blank, with Use template off", async () => {
		const onCreate = vi.fn(async () => {});
		render(<NewBoardDialog onCreate={onCreate} templates={templates} />);

		await openDialog();
		expect(
			screen.getByRole("switch", { name: "Use template" }),
		).not.toBeChecked();
		expect(screen.queryByRole("radio")).not.toBeInTheDocument();
		await userEvent.type(screen.getByLabelText("Name"), "Garden{Enter}");

		expect(onCreate).toHaveBeenCalledExactlyOnceWith("Garden");
	});

	it("with Use template on, creates the Board from the chosen Template", async () => {
		const onCreate = vi.fn(async () => {});
		render(<NewBoardDialog onCreate={onCreate} templates={templates} />);

		await openDialog();
		await userEvent.click(screen.getByRole("switch", { name: "Use template" }));
		expect(screen.getByRole("radio", { name: /Basic/ })).toBeChecked();
		await userEvent.click(screen.getByRole("radio", { name: /Software/ }));
		await userEvent.type(screen.getByLabelText("Name"), "App{Enter}");

		expect(onCreate).toHaveBeenCalledExactlyOnceWith("App", "software");
	});

	it("turns Use template off again when opened again", async () => {
		render(<NewBoardDialog onCreate={async () => {}} templates={templates} />);

		await openDialog();
		await userEvent.click(screen.getByRole("switch", { name: "Use template" }));
		await userEvent.type(screen.getByLabelText("Name"), "App{Enter}");
		await openDialog();

		expect(
			screen.getByRole("switch", { name: "Use template" }),
		).not.toBeChecked();
	});

	it("stays open and says so when creating fails", async () => {
		render(
			<NewBoardDialog
				onCreate={async () => {
					throw new Error("offline");
				}}
			/>,
		);

		await openDialog();
		await userEvent.type(screen.getByLabelText("Name"), "Garden{Enter}");

		expect(screen.getByRole("alert")).toHaveTextContent(
			"Couldn't create the board",
		);
		expect(screen.getByLabelText("Name")).toHaveValue("Garden");
	});
});
