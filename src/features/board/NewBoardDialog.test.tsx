import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { NewBoardDialog } from "./NewBoardDialog";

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
