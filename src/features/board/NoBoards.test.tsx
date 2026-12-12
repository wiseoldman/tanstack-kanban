import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { NoBoards } from "./NoBoards";

// Radix's Switch (Use template) measures itself, which jsdom can't do.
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

describe("NoBoards", () => {
	it("says there are no boards yet", () => {
		render(<NoBoards onCreate={async () => {}} />);

		expect(screen.getByText("No boards yet.")).toBeInTheDocument();
	});

	it("opens the New board dialog from its New board button and creates one", async () => {
		const onCreate = vi.fn(async () => {});
		render(
			<NoBoards
				onCreate={onCreate}
				templates={[{ id: "t1", name: "Sprint", summary: "3 columns" }]}
			/>,
		);

		await userEvent.click(screen.getByRole("button", { name: "New board" }));
		const dialog = screen.getByRole("dialog", { name: "New board" });
		expect(dialog).toHaveTextContent("Use template");
		await userEvent.type(screen.getByLabelText("Name"), "Garden");
		await userEvent.click(screen.getByRole("button", { name: "Create" }));

		expect(onCreate).toHaveBeenCalledWith("Garden");
	});
});
