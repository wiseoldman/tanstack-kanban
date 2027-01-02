import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { ProviderId } from "#/features/auth/providers";

import { SettingsPage, type SettingsTab } from "./SettingsPage";

function renderPage({
	providers = [],
	configured = [],
	linkFailed = false,
}: {
	providers?: ProviderId[];
	configured?: ProviderId[];
	linkFailed?: boolean;
} = {}) {
	const handlers = {
		onTabChange: vi.fn((_tab: SettingsTab) => {}),
		onRenameWorkspace: vi.fn(async (_name: string) => {}),
		onRename: vi.fn(async (_name: string) => {}),
		onLink: vi.fn(async (_provider: ProviderId) => {}),
		onUnlink: vi.fn(async (_provider: ProviderId) => {}),
		onDelete: vi.fn(async () => {}),
	};
	render(
		<SettingsPage
			tab="account"
			settings={{ name: "Ada", email: "ada@example.com", providers }}
			configured={configured}
			linkFailed={linkFailed}
			{...handlers}
		/>,
	);
	return handlers;
}

const signIns = () => screen.getByRole("list", { name: "Linked sign-ins" });
const row = (name: string) => within(signIns()).getByRole("listitem", { name });

describe("SettingsPage linked sign-ins", () => {
	it("shows whether Google and GitHub are linked", () => {
		renderPage({ providers: ["github"], configured: ["google", "github"] });

		expect(row("Google")).toHaveTextContent("Not linked");
		expect(row("GitHub")).toHaveTextContent("Linked");
		expect(row("GitHub")).not.toHaveTextContent("Not linked");
	});

	it("links a configured provider that isn't linked yet", async () => {
		const { onLink } = renderPage({ configured: ["google", "github"] });

		await userEvent.click(
			within(row("Google")).getByRole("button", { name: "Link Google" }),
		);

		expect(onLink).toHaveBeenCalledExactlyOnceWith("google");
	});

	it("unlinks a linked provider, even the only one", async () => {
		const { onUnlink } = renderPage({
			providers: ["github"],
			configured: ["github"],
		});

		await userEvent.click(
			within(row("GitHub")).getByRole("button", { name: "Unlink GitHub" }),
		);

		expect(onUnlink).toHaveBeenCalledExactlyOnceWith("github");
		expect(
			within(row("GitHub")).queryByRole("button", { name: "Link GitHub" }),
		).toBeNull();
	});

	it("says why when a provider came back without linking", () => {
		renderPage({ configured: ["google"], linkFailed: true });

		expect(screen.getByRole("alert")).toHaveTextContent(
			"That sign-in couldn't be linked. Link one that uses ada@example.com and isn't linked to another account.",
		);
	});

	it("offers no Link for a provider that isn't configured here", () => {
		renderPage({ configured: ["github"] });

		expect(within(row("Google")).queryByRole("button")).toBeNull();
		expect(
			within(row("GitHub")).getByRole("button", { name: "Link GitHub" }),
		).toBeInTheDocument();
	});
});

describe("SettingsPage profile", () => {
	it("shows the email as text under its label, not as a box", () => {
		renderPage();

		expect(screen.getByRole("term")).toHaveTextContent("Email");
		expect(screen.getByRole("definition")).toHaveTextContent("ada@example.com");
		expect(
			screen.queryByRole("textbox", { name: "Email" }),
		).not.toBeInTheDocument();
	});

	it("saves a new display name, trimmed", async () => {
		const { onRename } = renderPage();
		const name = screen.getByLabelText("Display name");
		expect(name).toHaveValue("Ada");

		await userEvent.clear(name);
		await userEvent.type(name, "  Ada Lovelace  ");
		await userEvent.click(screen.getByRole("button", { name: "Save" }));

		expect(onRename).toHaveBeenCalledExactlyOnceWith("Ada Lovelace");
		expect(await screen.findByRole("status")).toHaveTextContent("Saved");
	});

	it("can't save a blank name or the unchanged one", async () => {
		const { onRename } = renderPage();
		const save = screen.getByRole("button", { name: "Save" });
		expect(save).toBeDisabled();

		await userEvent.clear(screen.getByLabelText("Display name"));
		await userEvent.type(screen.getByLabelText("Display name"), "   {Enter}");

		expect(save).toBeDisabled();
		expect(onRename).not.toHaveBeenCalled();
	});

	it("takes a name of at most 50 characters", () => {
		renderPage();

		expect(screen.getByLabelText("Display name")).toHaveAttribute(
			"maxlength",
			"50",
		);
	});

	describe("when the name is changed elsewhere", () => {
		const page = (name: string) => (
			<SettingsPage
				tab="account"
				onTabChange={() => {}}
				onRenameWorkspace={async () => {}}
				settings={{ name, email: "ada@example.com", providers: [] }}
				configured={[]}
				onRename={async () => {}}
				onLink={async () => {}}
				onUnlink={async () => {}}
				onDelete={async () => {}}
			/>
		);

		it("shows the new name", () => {
			const { rerender } = render(page("Ada"));

			rerender(page("Grace"));

			expect(screen.getByLabelText("Display name")).toHaveValue("Grace");
			expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
		});

		it("keeps what was typed but not saved", async () => {
			const { rerender } = render(page("Ada"));
			await userEvent.type(screen.getByLabelText("Display name"), " L");

			rerender(page("Grace"));

			expect(screen.getByLabelText("Display name")).toHaveValue("Ada L");
		});
	});

	it("shows why a save failed and keeps what was typed", async () => {
		const { onRename } = renderPage();
		onRename.mockRejectedValueOnce(new Error("Couldn't save. Try again."));

		await userEvent.type(screen.getByLabelText("Display name"), "!{Enter}");

		expect(await screen.findByRole("alert")).toHaveTextContent(
			"Couldn't save. Try again.",
		);
		expect(screen.getByLabelText("Display name")).toHaveValue("Ada!");
	});
});

describe("SettingsPage delete account", () => {
	async function openDialog() {
		await userEvent.click(
			screen.getByRole("button", { name: "Delete account" }),
		);
		return screen.getByRole("alertdialog", { name: "Delete your account?" });
	}

	it("deletes only once the email is typed to confirm", async () => {
		const { onDelete } = renderPage();

		const dialog = await openDialog();
		const confirm = within(dialog).getByRole("button", {
			name: "Delete account",
		});
		expect(confirm).toBeDisabled();
		await userEvent.type(
			within(dialog).getByLabelText("Type ada@example.com to confirm"),
			"ada@example",
		);
		expect(confirm).toBeDisabled();
		await userEvent.type(
			within(dialog).getByLabelText("Type ada@example.com to confirm"),
			".com",
		);
		await userEvent.click(confirm);

		expect(onDelete).toHaveBeenCalledOnce();
	});

	it("Cancel deletes nothing and forgets what was typed", async () => {
		const { onDelete } = renderPage();

		const dialog = await openDialog();
		await userEvent.type(
			within(dialog).getByLabelText("Type ada@example.com to confirm"),
			"ada@example.com",
		);
		await userEvent.click(
			within(dialog).getByRole("button", { name: "Cancel" }),
		);
		const reopened = await openDialog();

		expect(onDelete).not.toHaveBeenCalled();
		expect(
			within(reopened).getByLabelText("Type ada@example.com to confirm"),
		).toHaveValue("");
	});

	it("stays open with the reason when the delete fails", async () => {
		const { onDelete } = renderPage();
		onDelete.mockRejectedValueOnce(new Error("Couldn't delete. Try again."));

		const dialog = await openDialog();
		await userEvent.type(
			within(dialog).getByLabelText("Type ada@example.com to confirm"),
			"ada@example.com",
		);
		await userEvent.click(
			within(dialog).getByRole("button", { name: "Delete account" }),
		);

		expect(await within(dialog).findByRole("alert")).toHaveTextContent(
			"Couldn't delete. Try again.",
		);
	});
});

describe("SettingsPage tabs", () => {
	function renderTab(tab: SettingsTab) {
		const handlers = {
			onTabChange: vi.fn((_tab: SettingsTab) => {}),
			onRenameWorkspace: vi.fn(async (_name: string) => {}),
		};
		render(
			<SettingsPage
				tab={tab}
				workspace={{ id: "w1", name: "Personal" }}
				settings={{ name: "Ada", email: "ada@example.com", providers: [] }}
				configured={[]}
				onRename={async () => {}}
				onLink={async () => {}}
				onUnlink={async () => {}}
				onDelete={async () => {}}
				{...handlers}
			/>,
		);
		return handlers;
	}

	it("shows Account by default, and asks to show Workspace", async () => {
		const { onTabChange } = renderTab("account");

		expect(screen.getByRole("tab", { name: "Account" })).toHaveAttribute(
			"aria-selected",
			"true",
		);
		expect(screen.getByLabelText("Display name")).toBeInTheDocument();
		expect(screen.queryByLabelText("Workspace name")).toBeNull();
		await userEvent.click(screen.getByRole("tab", { name: "Workspace" }));

		expect(onTabChange).toHaveBeenCalledExactlyOnceWith("workspace");
	});

	it("renames the Workspace, trimmed, on its tab", async () => {
		const { onRenameWorkspace } = renderTab("workspace");
		const name = screen.getByLabelText("Workspace name");
		expect(name).toHaveValue("Personal");
		expect(name).toHaveAttribute("maxlength", "40");
		expect(screen.queryByLabelText("Display name")).toBeNull();

		await userEvent.clear(name);
		await userEvent.type(name, "  Work  {Enter}");

		expect(onRenameWorkspace).toHaveBeenCalledExactlyOnceWith("Work");
		expect(await screen.findByRole("status")).toHaveTextContent("Saved");
	});

	it("says Delete account deletes the Workspaces too", async () => {
		renderTab("account");

		expect(screen.getByText(/^Deletes your Workspaces/)).toBeInTheDocument();
		await userEvent.click(
			screen.getByRole("button", { name: "Delete account" }),
		);

		expect(screen.getByRole("alertdialog")).toHaveTextContent(
			"Your Workspaces, boards, templates and sign-ins are deleted for good.",
		);
	});
});
