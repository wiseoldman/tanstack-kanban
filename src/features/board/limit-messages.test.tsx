import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { NewCardDialog } from "#/features/cards/NewCardDialog";
import { LabelsPanel } from "#/features/labels/LabelsPanel";
import {
	MakeTemplateDialog,
	NewTemplateDialog,
	UseTemplateDialog,
	UseTemplateMenuDialog,
} from "#/features/templates/UseTemplateDialog";

import { AddColumnDialog } from "./AddColumnDialog";
import { type Limited, limitError } from "./limits";
import { NewBoardDialog } from "./NewBoardDialog";

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

/** An action the server refuses because of `what`'s limit. */
const refusing = (what: Limited) => async () => {
	throw limitError(what);
};
const nothing = async () => {};
const menuDialog = { open: true, onOpenChange: () => {} };

async function submitName(field: string) {
	await userEvent.type(screen.getByLabelText(field), "Garden{Enter}");
}

describe("Creating past a limit", () => {
	beforeEach(() => vi.clearAllMocks());

	it("says so in the New board dialog", async () => {
		render(<NewBoardDialog onCreate={refusing("boards")} />);
		await userEvent.click(screen.getByRole("button", { name: "New" }));
		await submitName("Name");

		expect(screen.getByRole("alert")).toHaveTextContent(
			/^You can have at most 50 boards, archived ones included\.$/,
		);
	});

	it("says so in the New template dialog", async () => {
		render(<NewTemplateDialog onCreate={refusing("templates")} />);
		await userEvent.click(screen.getByRole("button", { name: "New" }));
		await submitName("Name");

		expect(screen.getByRole("alert")).toHaveTextContent(
			/^You can have at most 20 templates\.$/,
		);
	});

	it("says so in the Make template dialog", async () => {
		render(
			<MakeTemplateDialog
				boardName="Garden"
				onMake={refusing("cards")}
				{...menuDialog}
			/>,
		);
		await submitName("Template name");

		expect(screen.getByRole("alert")).toHaveTextContent(
			/^You can have at most 5,000 cards across your boards and templates\.$/,
		);
	});

	it("says so in both Use template dialogs", async () => {
		const { unmount } = render(
			<UseTemplateMenuDialog
				templateName="Basic"
				onUse={refusing("boards")}
				{...menuDialog}
			/>,
		);
		await submitName("Board name");
		expect(screen.getByRole("alert")).toHaveTextContent("at most 50 boards");
		unmount();

		render(
			<UseTemplateDialog templateName="Basic" onUse={refusing("boards")} />,
		);
		await userEvent.click(screen.getByRole("button", { name: "Use template" }));
		await submitName("Board name");
		expect(screen.getByRole("alert")).toHaveTextContent("at most 50 boards");
	});

	it("says so in the Add column dialog", async () => {
		render(<AddColumnDialog onAdd={refusing("columns")} />);
		await userEvent.click(screen.getByRole("button", { name: "Add column" }));
		await submitName("Name");

		expect(screen.getByRole("alert")).toHaveTextContent(
			/^A board or template can have at most 30 columns\.$/,
		);
	});

	it("says so in the Labels panel", async () => {
		render(
			<LabelsPanel
				labels={[]}
				actions={{
					create: refusing("labels"),
					update: nothing,
					delete: nothing,
				}}
				{...menuDialog}
			/>,
		);
		await submitName("New label");

		expect(screen.getByRole("alert")).toHaveTextContent(
			/^A board or template can have at most 50 labels\.$/,
		);
	});

	it("says so from the New card dialog", async () => {
		render(
			<NewCardDialog
				columnId="todo"
				columns={[{ id: "todo", name: "To do" }]}
				actions={{
					create: refusing("cards"),
					createLabel: async () => "",
					updateLabel: nothing,
					deleteLabel: nothing,
					close: () => {},
				}}
			/>,
		);
		await submitName("Title");

		expect(toast.error).toHaveBeenCalledExactlyOnceWith(
			"You can have at most 5,000 cards across your boards and templates.",
		);
	});
});
