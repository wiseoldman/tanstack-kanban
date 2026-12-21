import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

import { EditKeyDialog, type KeyOutcome } from "./EditKeyDialog";

/** The dialog with a button that opens it, as the Board actions menu does. */
function Harness({
	currentKey = "GAR",
	onSave,
}: {
	currentKey?: string | null;
	onSave: (key: string) => Promise<KeyOutcome>;
}) {
	const [open, setOpen] = useState(false);
	return (
		<>
			<button type="button" onClick={() => setOpen(true)}>
				Edit key
			</button>
			<EditKeyDialog
				open={open}
				onOpenChange={setOpen}
				currentKey={currentKey}
				onSave={onSave}
			/>
		</>
	);
}

async function openDialog() {
	await userEvent.click(screen.getByRole("button", { name: "Edit key" }));
	return screen.getByRole("dialog", { name: "Edit key" });
}

const keyBox = () => screen.getByRole("textbox", { name: "Key" });

describe("EditKeyDialog", () => {
	it("opens with the current key, saves the new one, and closes", async () => {
		const onSave = vi.fn(async (): Promise<KeyOutcome> => "saved");
		render(<Harness onSave={onSave} />);

		await openDialog();
		expect(keyBox()).toHaveValue("GAR");
		await userEvent.clear(keyBox());
		await userEvent.type(keyBox(), "YARD{Enter}");

		expect(onSave).toHaveBeenCalledExactlyOnceWith("YARD");
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
	});

	it("uppercases the key as you type, and takes at most 5 characters", async () => {
		const onSave = vi.fn(async (): Promise<KeyOutcome> => "saved");
		render(<Harness onSave={onSave} />);

		await openDialog();
		await userEvent.clear(keyBox());
		await userEvent.type(keyBox(), "yard12");

		expect(keyBox()).toHaveValue("YARD1");
	});

	it.each([
		["too short", "Y"],
		["not A-Z or a digit", "Y-1"],
	])("shows an error and saves nothing when the key is %s", async (_, key) => {
		const onSave = vi.fn(async (): Promise<KeyOutcome> => "saved");
		render(<Harness onSave={onSave} />);

		await openDialog();
		await userEvent.clear(keyBox());
		await userEvent.type(keyBox(), `${key}{Enter}`);

		expect(onSave).not.toHaveBeenCalled();
		expect(screen.getByRole("dialog")).toBeInTheDocument();
		expect(keyBox()).toHaveAccessibleDescription(
			expect.stringContaining("2 to 5 letters A–Z or digits"),
		);
		expect(keyBox()).toBeInvalid();
	});

	it("shows the server's verdict inline when another Board has the key", async () => {
		render(<Harness onSave={async () => "taken"} />);

		await openDialog();
		await userEvent.clear(keyBox());
		await userEvent.type(keyBox(), "MAL{Enter}");

		expect(screen.getByRole("dialog")).toBeInTheDocument();
		expect(keyBox()).toHaveValue("MAL");
		expect(keyBox()).toHaveAccessibleDescription(
			expect.stringContaining("Another of your boards already uses MAL"),
		);
	});

	it("clears the error once the key changes", async () => {
		render(<Harness onSave={async () => "taken"} />);

		await openDialog();
		await userEvent.clear(keyBox());
		await userEvent.type(keyBox(), "MAL{Enter}");
		await userEvent.type(keyBox(), "2");

		expect(keyBox()).not.toBeInvalid();
		expect(keyBox()).not.toHaveAccessibleDescription(
			expect.stringContaining("already uses"),
		);
	});

	it("stays open and says so when saving fails", async () => {
		render(
			<Harness
				onSave={async () => {
					throw new Error("offline");
				}}
			/>,
		);

		await openDialog();
		await userEvent.type(keyBox(), "D{Enter}");

		expect(screen.getByRole("alert")).toHaveTextContent(
			"Couldn't save the key. Try again.",
		);
		expect(keyBox()).toHaveValue("GARD");
	});

	it("starts again from the current key each time it opens, and Cancel saves nothing", async () => {
		const onSave = vi.fn(async (): Promise<KeyOutcome> => "taken");
		render(<Harness onSave={onSave} />);

		await openDialog();
		await userEvent.clear(keyBox());
		await userEvent.type(keyBox(), "MAL{Enter}");
		await userEvent.type(keyBox(), "2");
		await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
		await openDialog();

		expect(onSave).toHaveBeenCalledExactlyOnceWith("MAL");

		expect(keyBox()).toHaveValue("GAR");
		expect(keyBox()).not.toBeInvalid();
	});

	it("starts empty when the Board has no key yet", async () => {
		render(<Harness currentKey={null} onSave={async () => "saved"} />);

		await openDialog();

		expect(keyBox()).toHaveValue("");
	});
});
