import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { describe, expect, it, vi } from "vitest";

import type { LabelView } from "#/features/labels/LabelChip";

import { descriptionBox, typeDescription } from "./description-testing";
import { toDay } from "./due-date";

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
		updateLabel: vi.fn(async () => {}),
		deleteLabel: vi.fn(async () => {}),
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
const columnButton = () => screen.getByRole("button", { name: /^Column: / });
const closeButton = () => screen.getByRole("button", { name: "Close" });
const createButton = () => screen.getByRole("button", { name: "Create card" });

async function pickColumn(
	user: ReturnType<typeof userEvent.setup>,
	name: string,
) {
	await user.click(columnButton());
	await user.click(screen.getByRole("menuitemradio", { name }));
}

describe("NewCardDialog", () => {
	it("starts on the Column it was opened from, with the title box focused", () => {
		renderDialog();

		expect(
			screen.getByRole("dialog", { name: "New card" }),
		).toBeInTheDocument();
		expect(columnButton()).toHaveAccessibleName("Column: Doing");
		expect(titleBox()).toHaveFocus();
	});

	it("shows only placeholders, the row of controls, Create card and Close", async () => {
		render(
			<NewCardDialog
				columnId="doing"
				columns={columns}
				labels={labels}
				actions={actions()}
				dueDates
			/>,
		);
		await descriptionBox();

		expect(titleBox()).toHaveAttribute("placeholder", "Card title");
		expect(screen.queryByText("Title")).not.toBeInTheDocument();
		expect(screen.queryByText("Description")).not.toBeInTheDocument();
		expect(
			screen.getAllByRole("button").map((button) => button.textContent),
		).toEqual(["Doing", "Labels", "Add due date", "Create card", "Close"]);
	});

	it("lists the Columns with the one picked ticked, and Escape closes only the list", async () => {
		const { actions, user } = renderDialog();

		await user.click(columnButton());
		expect(
			screen.getAllByRole("menuitemradio").map((item) => item.textContent),
		).toEqual(["To do", "Doing", "Done"]);
		expect(screen.getByRole("menuitemradio", { name: "Doing" })).toBeChecked();
		await user.keyboard("{Escape}");

		expect(screen.queryByRole("menu")).not.toBeInTheDocument();
		expect(actions.close).not.toHaveBeenCalled();
		expect(columnButton()).toHaveFocus();
	});

	it("picks a Column with the keyboard, creating nothing yet", async () => {
		const { actions, user } = renderDialog();

		columnButton().focus();
		await user.keyboard("{Enter}{End}{Enter}");

		expect(columnButton()).toHaveAccessibleName("Column: Done");
		expect(columnButton()).toHaveFocus();
		expect(actions.create).not.toHaveBeenCalled();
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

		await pickColumn(user, "Done");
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

	it("asks for another Column when the picked one is deleted from the Board", async () => {
		const given = actions();
		const dialog = (left: typeof columns) => (
			<NewCardDialog columnId="doing" columns={left} actions={given} />
		);
		const { rerender } = render(dialog(columns));
		const user = userEvent.setup();
		await user.type(titleBox(), "Dig beds");

		rerender(dialog(columns.filter(({ id }) => id !== "doing")));
		expect(columnButton()).toHaveAccessibleName("Column: Pick a column");
		expect(createButton()).toBeDisabled();

		await pickColumn(user, "Done");
		await user.click(createButton());
		expect(given.create).toHaveBeenCalledWith(
			expect.objectContaining({ columnId: "done", title: "Dig beds" }),
		);
	});

	it("creates nothing on Close or Escape", async () => {
		const { actions, user } = renderDialog();

		await user.type(titleBox(), "Dig beds");
		await user.click(closeButton());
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
		await typeDescription(user, "Front and back.");
		await pickColumn(user, "To do");
		await user.click(createButton());

		expect(failing.create).toHaveBeenCalledOnce();
		expect(failing.close).not.toHaveBeenCalled();
		expect(toast.error).toHaveBeenCalledWith(
			"Couldn't create the card. Try again.",
		);
		expect(titleBox()).toHaveValue("Dig beds");
		expect(await descriptionBox()).toHaveTextContent("Front and back.");
		expect(columnButton()).toHaveAccessibleName("Column: To do");
		expect(createButton()).toBeEnabled();
	});

	it("can't be closed while the Card is being saved", async () => {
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
		await user.click(closeButton());
		expect(saving.close).not.toHaveBeenCalled();

		finish();
		await vi.waitFor(() => expect(saving.close).toHaveBeenCalledOnce());
	});

	it("doesn't create a Card with a description that is too long", async () => {
		const { user } = renderDialog();
		await user.type(titleBox(), "Dig beds");
		const box = await descriptionBox();
		box.focus();
		await user.paste("a".repeat(10_001));

		expect(screen.getByRole("alert")).toHaveTextContent("1 character too long");
		expect(createButton()).toBeDisabled();

		await typeDescription(user, "{Control>}a{/Control}Front.");
		expect(createButton()).toBeEnabled();
	});

	describe("with Labels", () => {
		const labelsButton = () =>
			screen.getByRole("button", { name: /^(\d+ l|L)abels/ });
		/** The colours of the dots on the Labels button, all hidden from screen readers. */
		const dots = () =>
			[
				...labelsButton().querySelectorAll('[aria-hidden="true"].rounded-full'),
			].map((dot) => dot.className.match(/bg-\w+-\d+/)?.[0]);
		const pick = async (
			user: ReturnType<typeof userEvent.setup>,
			...names: string[]
		) => {
			await user.click(labelsButton());
			const dialog = screen.getByRole("dialog", { name: "Labels" });
			for (const name of names) {
				await user.click(within(dialog).getByRole("checkbox", { name }));
			}
			return dialog;
		};

		it("saves nothing while Labels are ticked, then creates the Card with its description and Labels", async () => {
			const { actions, user } = renderDialog();

			await user.type(titleBox(), "Dig beds");
			await typeDescription(user, "Front{Enter}and back.");
			await pick(user, "Bugs", "Weeds", "Bugs");
			await user.keyboard("{Escape}");

			expect(actions.create).not.toHaveBeenCalled();
			expect(labelsButton()).toHaveAccessibleName("Labels: Weeds");
			await user.click(createButton());

			expect(actions.create).toHaveBeenCalledWith({
				columnId: "doing",
				title: "Dig beds",
				description: "Front\n\nand back.",
				labelIds: ["weeds"],
			});
		});

		it("picks Labels in the Board's Labels dialog, and Escape returns to the New card dialog", async () => {
			const { user } = renderDialog();
			const dialog = await pick(user, "Weeds");
			expect(
				within(dialog).getByRole("checkbox", { name: "Weeds" }),
			).toBeChecked();
			await user.keyboard("{Escape}");

			expect(
				screen.queryByRole("dialog", { name: "Labels" }),
			).not.toBeInTheDocument();
			expect(labelsButton()).toHaveAccessibleName("Labels: Weeds");
			await vi.waitFor(() => expect(labelsButton()).toHaveFocus());
		});

		it("names the one Label picked on the button itself, with its dot, and no chip beside it", async () => {
			const { user } = renderDialog();
			expect(labelsButton()).toHaveTextContent(/^Labels$/);
			expect(labelsButton()).toHaveAccessibleName("Labels");

			await pick(user, "Weeds");
			await user.keyboard("{Escape}");

			expect(labelsButton()).toHaveTextContent(/^Weeds$/);
			expect(labelsButton()).toHaveAccessibleName("Labels: Weeds");
			expect(dots()).toEqual(["bg-green-500"]);
			expect(screen.getAllByText("Weeds")).toHaveLength(1);
		});

		it("shows several picked as a count, with a dot for the first three by name, and names them all to screen readers", async () => {
			const many: LabelView[] = [
				...labels,
				{ id: "wet", name: "Wet", color: "blue" },
				{ id: "worms", name: "Worms", color: "pink" },
			];
			render(
				<NewCardDialog
					columnId="doing"
					columns={columns}
					labels={many}
					actions={actions()}
				/>,
			);
			const user = userEvent.setup();

			await pick(user, "Worms", "Weeds");
			await user.keyboard("{Escape}");
			expect(labelsButton()).toHaveTextContent(/^2 labels$/);
			expect(labelsButton()).toHaveAccessibleName("2 labels: Weeds, Worms");
			expect(dots()).toEqual(["bg-green-500", "bg-pink-500"]);

			await pick(user, "Wet", "Bugs");
			await user.keyboard("{Escape}");
			expect(labelsButton()).toHaveTextContent(/^4 labels$/);
			expect(labelsButton()).toHaveAccessibleName(
				"4 labels: Bugs, Weeds, Wet, Worms",
			);
			expect(dots()).toEqual(["bg-red-500", "bg-green-500", "bg-blue-500"]);

			await pick(user, "Wet", "Bugs", "Weeds", "Worms");
			await user.keyboard("{Escape}");
			expect(labelsButton()).toHaveTextContent(/^Labels$/);
			expect(dots()).toEqual([]);
		});

		it("keeps the Labels picked when the save fails", async () => {
			const create = vi
				.fn<NewCardDialogActions["create"]>()
				.mockRejectedValueOnce(new Error("offline"))
				.mockResolvedValueOnce();
			const { user } = renderDialog(actions({ create }));

			await user.type(titleBox(), "Dig beds");
			await pick(user, "Weeds");
			await user.keyboard("{Escape}");
			await user.click(createButton());
			expect(labelsButton()).toHaveAccessibleName("Labels: Weeds");

			await user.click(createButton());
			expect(create).toHaveBeenLastCalledWith(
				expect.objectContaining({ labelIds: ["weeds"] }),
			);
		});

		it("adds a Label created there to the Board at once, in the colour picked, and picks it", async () => {
			const given = actions();
			const { rerender } = render(
				<NewCardDialog
					columnId="doing"
					columns={columns}
					labels={labels}
					actions={given}
				/>,
			);
			const user = userEvent.setup();
			await user.type(titleBox(), "Dig beds");

			const dialog = await pick(user);
			await user.click(
				within(dialog).getByRole("button", {
					name: /^Colour of the new label/,
				}),
			);
			await user.click(
				await screen.findByRole("menuitemradio", { name: "Purple" }),
			);
			await user.type(within(dialog).getByLabelText("New label"), "Slugs");
			await user.click(within(dialog).getByRole("button", { name: "Add" }));
			expect(given.createLabel).toHaveBeenCalledWith("Slugs", "purple");
			// Adding the Label doesn't submit the New card form underneath.
			expect(given.create).not.toHaveBeenCalled();
			// The Board's Labels now include it.
			rerender(
				<NewCardDialog
					columnId="doing"
					columns={columns}
					labels={[...labels, { id: "slugs", name: "Slugs", color: "purple" }]}
					actions={given}
				/>,
			);
			expect(
				within(dialog).getByRole("checkbox", { name: "Slugs" }),
			).toBeChecked();
			await user.keyboard("{Escape}");
			expect(labelsButton()).toHaveAccessibleName("Labels: Slugs");

			await user.click(createButton());
			expect(given.create).toHaveBeenCalledWith(
				expect.objectContaining({ labelIds: ["slugs"] }),
			);
		});

		it("follows a picked Label renamed, recoloured or deleted on the Board", async () => {
			const given = actions();
			const { rerender } = render(
				<NewCardDialog
					columnId="doing"
					columns={columns}
					labels={labels}
					actions={given}
				/>,
			);
			const user = userEvent.setup();
			await user.type(titleBox(), "Dig beds");
			await pick(user, "Bugs", "Weeds");
			await user.keyboard("{Escape}");

			const rerenderWith = (changed: LabelView[]) =>
				rerender(
					<NewCardDialog
						columnId="doing"
						columns={columns}
						labels={changed}
						actions={given}
					/>,
				);
			rerenderWith([
				{ id: "aphids", name: "Aphids", color: "blue" },
				{ id: "bugs", name: "Beetles", color: "orange" },
				{ id: "weeds", name: "Weeds", color: "green" },
			]);
			expect(labelsButton()).toHaveAccessibleName("2 labels: Beetles, Weeds");
			expect(dots()).toEqual(["bg-orange-500", "bg-green-500"]);

			rerenderWith(labels.filter((label) => label.id !== "bugs"));
			expect(labelsButton()).toHaveTextContent(/^Weeds$/);
			await user.click(createButton());
			expect(given.create).toHaveBeenCalledWith(
				expect.objectContaining({ labelIds: ["weeds"] }),
			);
		});
	});

	describe("due date", () => {
		it("is saved together with the rest of the Card", async () => {
			const given = actions();
			render(
				<NewCardDialog
					columnId="doing"
					columns={columns}
					actions={given}
					dueDates
				/>,
			);
			const user = userEvent.setup();

			await user.type(titleBox(), "Dig beds");
			await user.click(screen.getByRole("button", { name: "Add due date" }));
			const picker = screen.getByRole("dialog", { name: "Due date" });
			await user.click(within(picker).getByRole("button", { name: /^Today/ }));
			expect(given.create).not.toHaveBeenCalled();
			await user.click(createButton());

			expect(given.create).toHaveBeenCalledOnce();
			expect(given.create).toHaveBeenCalledWith({
				columnId: "doing",
				title: "Dig beds",
				description: "",
				labelIds: [],
				dueOn: toDay(new Date()),
			});
		});

		it("isn't offered without `dueDates`, as on a Template", () => {
			renderDialog();

			expect(
				screen.queryByRole("button", { name: /due/i }),
			).not.toBeInTheDocument();
		});
	});
});
