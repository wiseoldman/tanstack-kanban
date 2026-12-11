import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { type CardActions, CardDialog } from "./CardDialog";

const card = {
	id: "dig",
	columnId: "todo",
	title: "Dig beds",
	description: "Front and back.",
};
const columns = [
	{ id: "todo", name: "To do" },
	{ id: "doing", name: "Doing" },
	{ id: "done", name: "Done" },
];

function actions(overrides: Partial<CardActions> = {}): CardActions {
	return {
		update: vi.fn(async () => {}),
		moveTo: vi.fn(),
		delete: vi.fn(async () => {}),
		close: vi.fn(),
		...overrides,
	};
}

function renderDialog(given = actions()) {
	render(<CardDialog card={card} columns={columns} actions={given} />);
	return { actions: given, user: userEvent.setup() };
}

const titleBox = () => screen.getByRole("textbox", { name: "Title" });
const descriptionBox = () =>
	screen.getByRole("textbox", { name: "Description" });

describe("CardDialog", () => {
	it("shows the Card's title, description and Column", () => {
		renderDialog();

		expect(
			screen.getByRole("dialog", { name: "Dig beds" }),
		).toBeInTheDocument();
		expect(titleBox()).toHaveValue("Dig beds");
		expect(descriptionBox()).toHaveValue("Front and back.");
		expect(screen.getByText("In To do")).toBeInTheDocument();
	});

	it("saves a new title, trimmed, on Enter", async () => {
		const { actions, user } = renderDialog();

		await user.clear(titleBox());
		await user.type(titleBox(), " Dig two beds {Enter}");

		expect(actions.update).toHaveBeenCalledOnce();
		expect(actions.update).toHaveBeenCalledWith({ title: "Dig two beds" });
	});

	it("saves a new title when leaving the box, and never a blank or unchanged one", async () => {
		const { actions, user } = renderDialog();

		await user.click(titleBox());
		await user.tab();
		expect(actions.update).not.toHaveBeenCalled();

		await user.clear(titleBox());
		await user.tab();
		expect(actions.update).not.toHaveBeenCalled();
		expect(titleBox()).toHaveValue("Dig beds");

		await user.type(titleBox(), "!");
		await user.tab();
		expect(actions.update).toHaveBeenCalledWith({ title: "Dig beds!" });
	});

	it("saves the description, as typed, when leaving the box", async () => {
		const { actions, user } = renderDialog();

		await user.type(descriptionBox(), "{Enter}Use the fork.");
		expect(actions.update).not.toHaveBeenCalled();
		await user.tab();

		expect(actions.update).toHaveBeenCalledWith({
			description: "Front and back.\nUse the fork.",
		});
	});

	it("moves the Card to another Column from Move to", async () => {
		const { actions, user } = renderDialog();

		await user.click(screen.getByRole("button", { name: "Move to" }));
		const menu = screen.getByRole("menu");
		expect(
			within(menu)
				.getAllByRole("menuitemradio")
				.map((item) => item.textContent),
		).toEqual(["To do", "Doing", "Done"]);
		expect(
			within(menu).getByRole("menuitemradio", { name: "To do" }),
		).toBeChecked();
		await user.click(within(menu).getByRole("menuitemradio", { name: "Done" }));

		expect(actions.moveTo).toHaveBeenCalledWith("done");
	});

	it("deletes the Card only after confirming", async () => {
		const { actions, user } = renderDialog();

		await user.click(screen.getByRole("button", { name: "Delete card" }));
		const confirm = screen.getByRole("alertdialog", {
			name: "Delete this card?",
		});
		await user.click(within(confirm).getByRole("button", { name: "Cancel" }));
		expect(actions.delete).not.toHaveBeenCalled();

		await user.click(screen.getByRole("button", { name: "Delete card" }));
		await user.click(
			within(screen.getByRole("alertdialog")).getByRole("button", {
				name: "Delete",
			}),
		);
		expect(actions.delete).toHaveBeenCalledOnce();
	});

	it("saves unsaved edits when it closes, before closing", async () => {
		const { actions, user } = renderDialog();

		await user.type(titleBox(), "!");
		await user.type(descriptionBox(), " Soon.");
		await user.keyboard("{Escape}");

		expect(actions.update).toHaveBeenCalledWith({ title: "Dig beds!" });
		expect(actions.update).toHaveBeenCalledWith({
			description: "Front and back. Soon.",
		});
		expect(actions.close).toHaveBeenCalledOnce();
	});

	it("closes on Escape and from its close button", async () => {
		const { actions, user } = renderDialog();

		await user.keyboard("{Escape}");
		await user.click(screen.getByRole("button", { name: "Close" }));

		expect(actions.close).toHaveBeenCalledTimes(2);
	});
});

describe("CardDialog's label picker", () => {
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

	const labels = [
		{ id: "bugs", name: "Bugs", color: "red" as const },
		{ id: "weeds", name: "Weeds", color: "green" as const },
	];

	function renderWithLabels() {
		const labelActions = {
			add: vi.fn(async () => {}),
			remove: vi.fn(async () => {}),
			create: vi.fn(async () => {}),
		};
		render(
			<CardDialog
				card={{ ...card, labelIds: ["weeds"] }}
				columns={columns}
				labels={labels}
				actions={actions()}
				labelActions={labelActions}
			/>,
		);
		return { labelActions, user: userEvent.setup() };
	}

	it("shows the Card's Labels, and adds and removes them", async () => {
		const { labelActions, user } = renderWithLabels();

		expect(screen.getByRole("dialog")).toHaveTextContent("Weeds");
		await user.click(screen.getByRole("button", { name: "Labels" }));
		expect(screen.getByRole("option", { name: "Weeds" })).toHaveAttribute(
			"data-checked",
			"true",
		);
		await user.click(screen.getByRole("option", { name: "Bugs" }));
		await user.click(screen.getByRole("option", { name: "Weeds" }));

		expect(labelActions.add).toHaveBeenCalledWith("bugs");
		expect(labelActions.remove).toHaveBeenCalledWith("weeds");
	});

	it("picks Labels in a Labels dialog over the Card dialog, and Escape closes only that", async () => {
		const { user } = renderWithLabels();
		const labelsButton = screen.getByRole("button", { name: "Labels" });

		await user.click(labelsButton);
		const picker = screen.getByRole("dialog", { name: "Labels" });
		expect(
			within(picker).getByRole("combobox", { name: "Find or create a label" }),
		).toHaveFocus();
		expect(within(picker).getByRole("option", { name: "Bugs" })).toBeVisible();

		await user.keyboard("{Escape}");
		expect(
			screen.queryByRole("dialog", { name: "Labels" }),
		).not.toBeInTheDocument();
		expect(screen.getByRole("dialog", { name: "Dig beds" })).toBeVisible();
		expect(labelsButton).toHaveFocus();
	});

	it("closes the Labels dialog with its close button, keeping the Card dialog open", async () => {
		const { user } = renderWithLabels();

		await user.click(screen.getByRole("button", { name: "Labels" }));
		const picker = screen.getByRole("dialog", { name: "Labels" });
		await user.click(within(picker).getByRole("button", { name: "Close" }));

		expect(
			screen.queryByRole("dialog", { name: "Labels" }),
		).not.toBeInTheDocument();
		expect(screen.getByRole("dialog", { name: "Dig beds" })).toBeVisible();
	});

	it("closes the Labels dialog on a click outside it, keeping the Card dialog open", async () => {
		const { user } = renderWithLabels();

		await user.click(screen.getByRole("button", { name: "Labels" }));
		expect(screen.getByRole("dialog", { name: "Labels" })).toBeVisible();
		// The top overlay is the Labels dialog's, over the Card dialog.
		const overlays = document.querySelectorAll("[data-slot=dialog-overlay]");
		await user.click(overlays[overlays.length - 1] as HTMLElement);

		expect(
			screen.queryByRole("dialog", { name: "Labels" }),
		).not.toBeInTheDocument();
		expect(screen.getByRole("dialog", { name: "Dig beds" })).toBeVisible();
	});

	it("offers to create a Label for a new name, but not for one the Board has", async () => {
		const { labelActions, user } = renderWithLabels();

		await user.click(screen.getByRole("button", { name: "Labels" }));
		const find = screen.getByRole("combobox", {
			name: "Find or create a label",
		});
		await user.type(find, "bugs");
		expect(
			screen.queryByRole("option", { name: /Create/ }),
		).not.toBeInTheDocument();

		await user.clear(find);
		await user.type(find, " Slugs ");
		await user.click(screen.getByRole("option", { name: "Create “Slugs”" }));

		expect(labelActions.create).toHaveBeenCalledWith("Slugs");
	});
});
