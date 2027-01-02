import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { SidebarProvider } from "#/components/ui/sidebar";
import { TooltipProvider } from "#/components/ui/tooltip";

import { WorkspaceMenu } from "./WorkspaceSwitcher";

const personal = { id: "w1", name: "Personal" };
const work = { id: "w2", name: "work" };

function renderMenu(current = personal) {
	const onSwitch = vi.fn();
	const onCreate = vi.fn(async () => {});
	render(
		<TooltipProvider>
			<SidebarProvider>
				<WorkspaceMenu
					workspaces={[personal, work]}
					current={current}
					onSwitch={onSwitch}
					onCreate={onCreate}
				/>
			</SidebarProvider>
		</TooltipProvider>,
	);
	return { onSwitch, onCreate, user: userEvent.setup() };
}

const trigger = () => screen.getByRole("button", { name: /^Workspace:/ });

describe("WorkspaceMenu", () => {
	it.each([
		["Personal", "P"],
		["work", "W"],
		["😀 fun", "😀"],
	])("shows %s with its initial %s", (name, initial) => {
		renderMenu({ id: "w", name });

		expect(trigger()).toHaveTextContent(name);
		// The name says it; the initial is only for the eye.
		expect(screen.getByText(initial)).toHaveAttribute("aria-hidden", "true");
	});

	it("lists the Workspaces, marks the current one and switches", async () => {
		const { user, onSwitch } = renderMenu();

		await user.click(trigger());
		const items = screen.getAllByRole("menuitem");
		expect(items.map((item) => item.textContent)).toEqual([
			"PPersonal",
			"Wwork",
			"Create workspace",
		]);
		expect(items[0]).toHaveAttribute("aria-current", "true");
		expect(items[1]).not.toHaveAttribute("aria-current");

		await user.click(screen.getByRole("menuitem", { name: "work" }));

		expect(onSwitch).toHaveBeenCalledWith("w2");
	});

	it("asks for a name and creates the Workspace", async () => {
		const { user, onCreate } = renderMenu();

		await user.click(trigger());
		await user.click(
			screen.getByRole("menuitem", { name: "Create workspace" }),
		);
		await user.type(screen.getByLabelText("Name"), "  Club  ");
		await user.click(screen.getByRole("button", { name: "Create" }));

		expect(onCreate).toHaveBeenCalledWith("Club");
	});
});
