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
import { describe, expect, it, onTestFinished, vi } from "vitest";

import { AppShell } from "./AppShell";

// jsdom has no matchMedia, which the sidebar reads to pick desktop or phone.
function stubViewport(width: number) {
	vi.stubGlobal("innerWidth", width);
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

async function renderShellAt(path: string) {
	const rootRoute = createRootRoute({
		component: () => (
			<AppShell userMenu={<span>Signed-in user</span>}>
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
