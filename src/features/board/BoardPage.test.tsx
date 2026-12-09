import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { type BoardActions, BoardNotFound, BoardPage } from "./BoardPage";

const board = { id: "garden", name: "Garden" };
const columns = [
	{ id: "todo", name: "To do" },
	{ id: "doing", name: "Doing" },
	{ id: "done", name: "Done" },
];

function actions(overrides: Partial<BoardActions> = {}): BoardActions {
	return {
		renameBoard: vi.fn(async () => {}),
		deleteBoard: vi.fn(async () => {}),
		addColumn: vi.fn(async () => {}),
		renameColumn: vi.fn(async () => {}),
		deleteColumn: vi.fn(async () => {}),
		moveColumn: vi.fn(async () => {}),
		...overrides,
	};
}

function renderPage(given = actions(), shown = columns) {
	render(<BoardPage board={board} columns={shown} actions={given} />);
	return { actions: given, user: userEvent.setup() };
}

const columnHeadings = () =>
	screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);

describe("BoardPage", () => {
	it("shows the Board's name and its Columns in order", () => {
		renderPage();

		expect(
			screen.getByRole("heading", { level: 1, name: "Garden" }),
		).toBeInTheDocument();
		expect(columnHeadings()).toEqual(["To do", "Doing", "Done"]);
	});

	it("says when the Board has no Columns yet", () => {
		renderPage(actions(), []);

		expect(screen.getByText("No columns yet.")).toBeInTheDocument();
	});

	it("renames the Board when its name is clicked", async () => {
		const { actions, user } = renderPage();

		await user.click(screen.getByRole("button", { name: "Garden" }));
		const input = screen.getByRole("textbox", { name: "Board name" });
		await user.clear(input);
		await user.type(input, " Allotment {Enter}");

		expect(actions.renameBoard).toHaveBeenCalledWith("Allotment");
		expect(
			screen.queryByRole("textbox", { name: "Board name" }),
		).not.toBeInTheDocument();
	});

	it("keeps the name when a rename is cancelled, left blank or unchanged", async () => {
		const { actions, user } = renderPage();

		await user.click(screen.getByRole("button", { name: "Garden" }));
		await user.type(
			screen.getByRole("textbox", { name: "Board name" }),
			"x{Escape}",
		);
		await user.click(screen.getByRole("button", { name: "Garden" }));
		await user.clear(screen.getByRole("textbox", { name: "Board name" }));
		await user.keyboard("{Enter}");
		await user.click(screen.getByRole("button", { name: "Garden" }));
		await user.keyboard("{Enter}");

		expect(actions.renameBoard).not.toHaveBeenCalled();
		expect(
			screen.getByRole("heading", { level: 1, name: "Garden" }),
		).toBeInTheDocument();
	});

	it("deletes the Board only after confirming", async () => {
		const { actions, user } = renderPage();

		await user.click(screen.getByRole("button", { name: "Delete board" }));
		const dialog = screen.getByRole("alertdialog", {
			name: "Delete this board?",
		});
		await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
		expect(actions.deleteBoard).not.toHaveBeenCalled();

		await user.click(screen.getByRole("button", { name: "Delete board" }));
		await user.click(
			within(screen.getByRole("alertdialog")).getByRole("button", {
				name: "Delete",
			}),
		);
		expect(actions.deleteBoard).toHaveBeenCalledOnce();
	});

	it("adds Columns from Add column, one after another", async () => {
		const { actions, user } = renderPage();

		await user.click(screen.getByRole("button", { name: "Add column" }));
		await user.type(
			screen.getByRole("textbox", { name: "Column name" }),
			"Review{Enter}",
		);
		await user.type(
			screen.getByRole("textbox", { name: "Column name" }),
			"Shipped{Enter}",
		);

		expect(actions.addColumn).toHaveBeenNthCalledWith(1, "Review");
		expect(actions.addColumn).toHaveBeenNthCalledWith(2, "Shipped");
		expect(screen.getByRole("textbox", { name: "Column name" })).toHaveValue(
			"",
		);
	});

	it("renames a Column when its name is clicked", async () => {
		const { actions, user } = renderPage();

		await user.click(screen.getByRole("button", { name: "Doing" }));
		const input = screen.getByRole("textbox", { name: "Column name" });
		await user.clear(input);
		await user.type(input, "In progress{Enter}");

		expect(actions.renameColumn).toHaveBeenCalledWith("doing", "In progress");
	});

	it("deletes a Column only after confirming", async () => {
		const { actions, user } = renderPage();

		await user.click(
			screen.getByRole("button", { name: "Delete column Doing" }),
		);
		const dialog = screen.getByRole("alertdialog", {
			name: "Delete the column “Doing”?",
		});
		await user.click(within(dialog).getByRole("button", { name: "Delete" }));

		expect(actions.deleteColumn).toHaveBeenCalledWith("doing");
	});

	it("gives each Column a handle to move it with", () => {
		renderPage();

		expect(
			screen.getByRole("button", { name: "Move column Doing" }),
		).toBeInTheDocument();
	});
});

describe("BoardNotFound", () => {
	it("says the Board was not found", () => {
		render(<BoardNotFound />);

		expect(
			screen.getByRole("heading", { level: 1, name: "Board not found" }),
		).toBeInTheDocument();
	});
});
