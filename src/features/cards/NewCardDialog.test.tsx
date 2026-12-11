import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { beforeAll, describe, expect, it, vi } from "vitest";

import type { LabelView } from "#/features/labels/LabelChip";

import { NewCardDialog, type NewCardDialogActions } from "./NewCardDialog";

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

const columns = [
	{ id: "todo", name: "To do" },
	{ id: "doing", name: "Doing" },
	{ id: "done", name: "Done" },
];
const labels: LabelView[] = [
	{ id: "bugs", name: "Bugs", color: "red" },
	{ id: "weeds", name: "Weeds", color: "green" },
];

function actions(
	overrides: Partial<NewCardDialogActions> = {},
): NewCardDialogActions {
	return {
		create: vi.fn(async () => {}),
		createLabel: vi.fn(async () => "slugs"),
		close: vi.fn(),
		...overrides,
	};
}

function renderDialog(given = actions()) {
	render(
		<NewCardDialog
			columnId="doing"
			columns={columns}
			labels={labels}
			actions={given}
		/>,
	);
	return { actions: given, user: userEvent.setup() };
}

const titleBox = () => screen.getByRole("textbox", { name: "Title" });
const columnSelect = () => screen.getByRole("combobox", { name: "Column" });
const descriptionBox = () =>
	screen.getByRole("textbox", { name: "Description" });
const createButton = () => screen.getByRole("button", { name: "Create card" });

describe("NewCardDialog", () => {
	it("starts on the Column it was opened from, with the title box focused", () => {
		renderDialog();

		expect(
			screen.getByRole("dialog", { name: "New card" }),
		).toBeInTheDocument();
		expect(columnSelect()).toHaveValue("doing");
		expect(titleBox()).toHaveFocus();
	});

	it("can't create a Card with a blank title", async () => {
		const { actions, user } = renderDialog();

		expect(createButton()).toBeDisabled();
		await user.type(titleBox(), "   {Enter}");

		expect(createButton()).toBeDisabled();
		expect(actions.create).not.toHaveBeenCalled();
	});

	it("creates the Card, trimmed, in the Column chosen, on Enter, and closes", async () => {
		const { actions, user } = renderDialog();

		await user.selectOptions(columnSelect(), "Done");
		await user.type(titleBox(), " Dig beds {Enter}");

		expect(actions.create).toHaveBeenCalledOnce();
		expect(actions.create).toHaveBeenCalledWith({
			columnId: "done",
			title: "Dig beds",
			description: "",
			labelIds: [],
		});
		expect(actions.close).toHaveBeenCalledOnce();
	});

	it("creates nothing on Cancel or Escape", async () => {
		const { actions, user } = renderDialog();

		await user.type(titleBox(), "Dig beds");
		await user.click(screen.getByRole("button", { name: "Cancel" }));
		await user.keyboard("{Escape}");

		expect(actions.close).toHaveBeenCalledTimes(2);
		expect(actions.create).not.toHaveBeenCalled();
	});

	it("keeps what was typed, and says so, when the save fails", async () => {
		const { actions: failing, user } = renderDialog(
			actions({
				create: vi.fn(async () => {
					throw new Error("offline");
				}),
			}),
		);

		await user.type(titleBox(), "Dig beds");
		await user.type(descriptionBox(), "Front and back.");
		await user.selectOptions(columnSelect(), "To do");
		await user.click(createButton());

		expect(failing.create).toHaveBeenCalledOnce();
		expect(failing.close).not.toHaveBeenCalled();
		expect(toast.error).toHaveBeenCalledWith(
			"Couldn't create the card. Try again.",
		);
		expect(titleBox()).toHaveValue("Dig beds");
		expect(descriptionBox()).toHaveValue("Front and back.");
		expect(columnSelect()).toHaveValue("todo");
		expect(createButton()).toBeEnabled();
	});

	it("can't be cancelled while the Card is being saved", async () => {
		let finish = () => {};
		const { actions: saving, user } = renderDialog(
			actions({
				create: vi.fn(
					() =>
						new Promise<void>((resolve) => {
							finish = resolve;
						}),
				),
			}),
		);

		await user.type(titleBox(), "Dig beds{Enter}");
		await user.keyboard("{Escape}");
		await user.click(screen.getByRole("button", { name: "Cancel" }));
		expect(saving.close).not.toHaveBeenCalled();

		finish();
		await vi.waitFor(() => expect(saving.close).toHaveBeenCalledOnce());
	});

	describe("with Labels", () => {
		// cmdk measures and scrolls its list, which jsdom can't do.
		beforeAll(() => {
			vi.stubGlobal(
				"ResizeObserver",
				class {
					observe() {}
					unobserve() {}
					disconnect() {}
				},
			);
			Element.prototype.scrollIntoView = () => {};
		});

		it("saves nothing while Labels are picked, then creates the Card with its description and Labels", async () => {
			const { actions, user } = renderDialog();

			await user.type(titleBox(), "Dig beds");
			await user.type(descriptionBox(), "Front{Enter}and back.");
			await user.click(screen.getByRole("button", { name: "Labels" }));
			await user.click(screen.getByRole("option", { name: "Bugs" }));
			await user.click(screen.getByRole("option", { name: "Weeds" }));
			await user.click(screen.getByRole("option", { name: "Bugs" }));
			await user.keyboard("{Escape}");

			expect(actions.create).not.toHaveBeenCalled();
			expect(
				screen.getByRole("dialog", { name: "New card" }),
			).toHaveTextContent("Weeds");
			await user.click(createButton());

			expect(actions.create).toHaveBeenCalledWith({
				columnId: "doing",
				title: "Dig beds",
				description: "Front\nand back.",
				labelIds: ["weeds"],
			});
		});

		it("picks Labels in a Labels dialog, and Escape returns to the New card dialog", async () => {
			const { user } = renderDialog();
			const labelsButton = screen.getByRole("button", { name: "Labels" });

			await user.click(labelsButton);
			const picker = screen.getByRole("dialog", { name: "Labels" });
			await user.click(within(picker).getByRole("option", { name: "Weeds" }));
			await user.keyboard("{Escape}");

			expect(
				screen.queryByRole("dialog", { name: "Labels" }),
			).not.toBeInTheDocument();
			expect(
				screen.getByRole("dialog", { name: "New card" }),
			).toHaveTextContent("Weeds");
			expect(labelsButton).toHaveFocus();
		});

		it("keeps the Labels picked when the save fails", async () => {
			const create = vi
				.fn<NewCardDialogActions["create"]>()
				.mockRejectedValueOnce(new Error("offline"))
				.mockResolvedValueOnce();
			const { user } = renderDialog(actions({ create }));

			await user.type(titleBox(), "Dig beds");
			await user.click(screen.getByRole("button", { name: "Labels" }));
			await user.click(screen.getByRole("option", { name: "Weeds" }));
			await user.keyboard("{Escape}");
			await user.click(createButton());
			expect(
				screen.getByRole("dialog", { name: "New card" }),
			).toHaveTextContent("Weeds");

			await user.click(createButton());
			expect(create).toHaveBeenLastCalledWith(
				expect.objectContaining({ labelIds: ["weeds"] }),
			);
		});

		it("adds a Label created from the picker to the Board at once, and picks it", async () => {
			const { actions, user } = renderDialog();

			await user.click(screen.getByRole("button", { name: "Labels" }));
			await user.type(
				screen.getByRole("combobox", { name: "Find or create a label" }),
				"Slugs",
			);
			await user.click(screen.getByRole("option", { name: "Create “Slugs”" }));
			expect(actions.createLabel).toHaveBeenCalledWith("Slugs");
			await user.keyboard("{Escape}");

			await user.type(titleBox(), "Dig beds");
			await user.click(createButton());
			expect(actions.create).toHaveBeenCalledWith(
				expect.objectContaining({ labelIds: ["slugs"] }),
			);
		});
	});
});
