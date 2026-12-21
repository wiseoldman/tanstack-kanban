import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	Outlet,
	RouterProvider,
} from "@tanstack/react-router";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { describe, expect, it, onTestFinished, vi } from "vitest";

import { UserMenu } from "#/features/auth/UserMenu";

import { AppShell } from "./AppShell";

// jsdom has no matchMedia, which the sidebar reads to pick desktop or phone,
// nor ResizeObserver, which a nav link's tooltip uses to place itself.
function stubViewport(width: number) {
	vi.stubGlobal("innerWidth", width);
	vi.stubGlobal(
		"ResizeObserver",
		class {
			observe() {}
			unobserve() {}
			disconnect() {}
		},
	);
	vi.stubGlobal("matchMedia", (query: string) => ({
		matches: false,
		media: query,
		addEventListener: () => {},
		removeEventListener: () => {},
	}));
	onTestFinished(() => {
		vi.unstubAllGlobals();
	});
}

async function renderShellAt(
	path: string,
	userMenu: ReactNode = <span>Signed-in user</span>,
) {
	const rootRoute = createRootRoute({
		component: () => (
			<AppShell userMenu={userMenu}>
				<Outlet />
			</AppShell>
		),
	});
	const page = (routePath: string, heading: string) =>
		createRoute({
			getParentRoute: () => rootRoute,
			path: routePath,
			component: () => <h1>{heading}</h1>,
		});
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			page("/", "Boards page"),
			page("/boards/$boardId", "Board page"),
			page("/templates", "Templates page"),
			page("/settings", "Settings page"),
		]),
		history: createMemoryHistory({ initialEntries: [path] }),
	});
	await act(() => router.load());
	render(<RouterProvider router={router} />);
	return router;
}

const nav = () => screen.getByRole("navigation", { name: "Main" });

describe("AppShell", () => {
	it("links to Boards, Templates and Settings and marks the current page", async () => {
		stubViewport(1280);
		await renderShellAt("/templates");

		const links = within(nav()).getAllByRole("link");
		expect(links.map((link) => link.textContent)).toEqual([
			"Boards",
			"Templates",
			"Settings",
		]);
		expect(
			within(nav()).getByRole("link", { name: "Templates" }),
		).toHaveAttribute("aria-current", "page");
		expect(
			within(nav()).getByRole("link", { name: "Boards" }),
		).not.toHaveAttribute("aria-current");
		// The highlight follows the same rule.
		expect(
			within(nav()).getByRole("link", { name: "Templates" }),
		).toHaveAttribute("data-active", "true");
		expect(within(nav()).getByRole("link", { name: "Boards" })).toHaveAttribute(
			"data-active",
			"false",
		);
	});

	it("marks Boards current on a Board page, and only Boards (#238)", async () => {
		stubViewport(1280);
		await renderShellAt("/boards/b1");

		const boards = within(nav()).getByRole("link", { name: "Boards" });
		expect(boards).toHaveAttribute("aria-current", "page");
		expect(boards).toHaveAttribute("data-active", "true");
		for (const name of ["Templates", "Settings"]) {
			const link = within(nav()).getByRole("link", { name });
			expect(link).not.toHaveAttribute("aria-current");
			expect(link).toHaveAttribute("data-active", "false");
		}
	});

	it("moves the current mark when navigating", async () => {
		stubViewport(1280);
		await renderShellAt("/");

		await userEvent.click(
			within(nav()).getByRole("link", { name: "Settings" }),
		);

		expect(
			await screen.findByRole("heading", { name: "Settings page" }),
		).toBeVisible();
		expect(
			within(nav()).getByRole("link", { name: "Settings" }),
		).toHaveAttribute("aria-current", "page");
		expect(
			within(nav()).getByRole("link", { name: "Boards" }),
		).not.toHaveAttribute("aria-current");
	});

	it("shows the user menu slot at the bottom of the sidebar", async () => {
		stubViewport(1280);
		await renderShellAt("/");

		expect(screen.getByText("Signed-in user")).toBeVisible();
	});

	it("shows the app mark before the product name, without changing the link's name", async () => {
		stubViewport(1280);
		await renderShellAt("/");

		const home = screen.getByRole("link", { name: "TanStack Kanban" });
		const mark = home.querySelector('[data-slot="app-mark"]');
		expect(mark).toBeInTheDocument();
		expect(mark).toHaveAttribute("aria-hidden", "true");
		expect(home.firstElementChild).toBe(mark);
	});

	it("collapses to icons and expands again, naming what its button will do", async () => {
		stubViewport(1280);
		await renderShellAt("/");
		const sidebar = () =>
			document.querySelector('[data-slot="sidebar"]') as HTMLElement;
		expect(sidebar()).toHaveAttribute("data-state", "expanded");

		await userEvent.click(
			screen.getByRole("button", { name: "Collapse sidebar" }),
		);
		expect(sidebar()).toHaveAttribute("data-state", "collapsed");
		expect(sidebar()).toHaveAttribute("data-collapsible", "icon");
		expect(
			screen.queryByRole("button", { name: "Collapse sidebar" }),
		).not.toBeInTheDocument();

		await userEvent.click(
			screen.getByRole("button", { name: "Expand sidebar" }),
		);
		expect(sidebar()).toHaveAttribute("data-state", "expanded");
	});

	it("collapsed, the header shows only the expand button: no wordmark and no icon", async () => {
		stubViewport(1280);
		await renderShellAt("/");
		const wordmark = () =>
			screen.queryByRole("link", { name: "TanStack Kanban" });
		expect(wordmark()).toBeInTheDocument();

		await userEvent.click(
			screen.getByRole("button", { name: "Collapse sidebar" }),
		);
		expect(wordmark()).not.toBeInTheDocument();
		expect(document.querySelector('[data-slot="sidebar"] img')).toBeNull();

		await userEvent.click(
			screen.getByRole("button", { name: "Expand sidebar" }),
		);
		expect(wordmark()).toBeInTheDocument();
	});

	it("collapsed, nav links keep their names, mark the current page and name themselves in a tooltip", async () => {
		stubViewport(1280);
		await renderShellAt("/templates");
		await userEvent.click(
			screen.getByRole("button", { name: "Collapse sidebar" }),
		);

		const templates = within(nav()).getByRole("link", { name: "Templates" });
		expect(templates).toHaveAttribute("aria-current", "page");
		expect(
			within(nav()).getByRole("link", { name: "Boards" }),
		).not.toHaveAttribute("aria-current");

		await userEvent.hover(templates);
		expect(await screen.findByRole("tooltip")).toHaveTextContent("Templates");
	});

	// A default name is the email's local part, so its parts make initials too.
	it.each([
		["Ada Lovelace", "AL"],
		["grace.b-hopper", "GH"],
		["ada", "A"],
	])(
		"collapsed, the User menu is an avatar with %s's initials (%s), and still opens beside the rail",
		async (name, letters) => {
			stubViewport(1280);
			await renderShellAt(
				"/",
				<UserMenu
					user={{ id: "u1", name, email: "ada@example.test" }}
					onSignOut={() => {}}
				/>,
			);
			await userEvent.click(
				screen.getByRole("button", { name: "Collapse sidebar" }),
			);

			const trigger = screen.getByRole("button", {
				name: `User menu for ${name}`,
			});
			expect(trigger).toHaveTextContent(letters);

			await userEvent.click(trigger);
			expect(
				await screen.findByRole("menuitem", { name: "Sign out" }),
			).toBeVisible();
			expect(screen.getByRole("menu")).toHaveAttribute("data-side", "right");
		},
	);

	it("on phones hides the navigation behind a menu button, and closes it on navigation", async () => {
		stubViewport(390);
		await renderShellAt("/");

		expect(
			screen.queryByRole("navigation", { name: "Main" }),
		).not.toBeInTheDocument();

		await userEvent.click(screen.getByRole("button", { name: "Open menu" }));
		const sheet = await screen.findByRole("dialog");
		await userEvent.click(
			within(sheet).getByRole("link", { name: "Templates" }),
		);

		expect(
			await screen.findByRole("heading", { name: "Templates page" }),
		).toBeVisible();
		await vi.waitFor(() =>
			expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
		);
	});
});
