import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { AddColumnDialog } from "./AddColumnDialog";

async function openDialog() {
	await userEvent.click(screen.getByRole("button", { name: "Add column" }));
	return screen.getByRole("dialog", { name: "Add column" });
}

describe("AddColumnDialog", () => {
	it("asks for a name, adds the Column with it, and closes", async () => {
		const onAdd = vi.fn(async () => {});
		render(<AddColumnDialog onAdd={onAdd} />);

		await openDialog();
		await userEvent.type(screen.getByLabelText("Name"), "  Review  {Enter}");

		expect(onAdd).toHaveBeenCalledExactlyOnceWith("Review");
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
	});

	it("can't add a Column without a name", async () => {
		const onAdd = vi.fn(async () => {});
		render(<AddColumnDialog onAdd={onAdd} />);

		await openDialog();
		const add = screen.getByRole("button", { name: "Add" });
		expect(add).toBeDisabled();
		await userEvent.type(screen.getByLabelText("Name"), "   ");
		expect(add).toBeDisabled();

		await userEvent.type(screen.getByLabelText("Name"), "{Enter}");
		expect(onAdd).not.toHaveBeenCalled();
	});

	it("takes a name of at most 40 characters", async () => {
		const onAdd = vi.fn(async () => {});
		render(<AddColumnDialog onAdd={onAdd} />);

		await openDialog();
		await userEvent.type(screen.getByLabelText("Name"), "x".repeat(45));
		await userEvent.type(screen.getByLabelText("Name"), "{Enter}");

		expect(onAdd).toHaveBeenCalledExactlyOnceWith("x".repeat(40));
	});

	it("stays open, says so and keeps the name when adding fails", async () => {
		render(
			<AddColumnDialog
				onAdd={async () => {
					throw new Error("offline");
				}}
			/>,
		);

		await openDialog();
		await userEvent.type(screen.getByLabelText("Name"), "Review{Enter}");

		expect(screen.getByRole("dialog")).toBeInTheDocument();
		expect(screen.getByRole("alert")).toHaveTextContent(
			"Couldn't add the column",
		);
		expect(screen.getByLabelText("Name")).toHaveValue("Review");
	});

	it.each([
		[
			"Cancel",
			() => userEvent.click(screen.getByRole("button", { name: "Cancel" })),
		],
		["Escape", () => userEvent.keyboard("{Escape}")],
	])(
		"closes on %s without adding, and starts empty when opened again",
		async (_, close) => {
			const onAdd = vi.fn(async () => {});
			render(<AddColumnDialog onAdd={onAdd} />);

			await openDialog();
			await userEvent.type(screen.getByLabelText("Name"), "Review");
			await close();

			expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
			expect(onAdd).not.toHaveBeenCalled();
			await openDialog();
			expect(screen.getByLabelText("Name")).toHaveValue("");
		},
	);
});
