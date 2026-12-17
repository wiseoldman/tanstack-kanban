import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	RouterProvider,
} from "@tanstack/react-router";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import { BoardList } from "./BoardList";

/** Renders `ui` at `/` inside a router that also knows `/boards/$boardId`. */
async function renderInRouter(ui: ReactNode) {
	const rootRoute = createRootRoute();
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			createRoute({
				getParentRoute: () => rootRoute,
				path: "/",
				component: () => ui,
			}),
			createRoute({
				getParentRoute: () => rootRoute,
				path: "/boards/$boardId",
				component: () => <h1>Board page</h1>,
			}),
		]),
		history: createMemoryHistory({ initialEntries: ["/"] }),
	});
	await act(() => router.load());
	render(<RouterProvider router={router} />);
	return router;
}

const noop = async () => {};

describe("BoardList", () => {
	it("is headed Boards", async () => {
		await renderInRouter(<BoardList boards={[]} onCreate={noop} />);

		expect(
			screen.getByRole("heading", { level: 1, name: "Boards" }),
		).toBeInTheDocument();
	});

	it("with no Boards, offers New board in the empty state instead of New in the header", async () => {
		await renderInRouter(<BoardList boards={[]} onCreate={noop} />);

		expect(screen.getByText("No boards yet.")).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "New board" }),
		).toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: "New" }),
		).not.toBeInTheDocument();
		expect(screen.queryByRole("list")).not.toBeInTheDocument();
	});

	it("with Boards, offers New in the header", async () => {
		await renderInRouter(
			<BoardList
				boards={[{ id: "1", name: "Garden", cardCount: 0 }]}
				onCreate={noop}
			/>,
		);

		expect(screen.getByRole("button", { name: "New" })).toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: "New board" }),
		).not.toBeInTheDocument();
	});

	it("lists each Board by name, in the order given, as a link to its page", async () => {
		const router = await renderInRouter(
			<BoardList
				boards={[
					{ id: "1", name: "Home renovation", cardCount: 12 },
					{ id: "2", name: "Garden", cardCount: 0 },
				]}
				onCreate={noop}
			/>,
		);

		const links = screen.getAllByRole("link");
		expect(links.map((link) => link.textContent)).toEqual([
			"Home renovation 12 cards",
			"Garden 0 cards",
		]);
		expect(links.map((link) => link.getAttribute("href"))).toEqual([
			"/boards/1",
			"/boards/2",
		]);
		expect(screen.queryByText("No boards yet.")).not.toBeInTheDocument();

		await userEvent.click(screen.getByRole("link", { name: "Garden 0 cards" }));
		expect(router.state.location.pathname).toBe("/boards/2");
	});

	it("shows each Board's Card count, with card or cards", async () => {
		await renderInRouter(
			<BoardList
				boards={[
					{ id: "1", name: "None", cardCount: 0 },
					{ id: "2", name: "One", cardCount: 1 },
					{ id: "3", name: "Two", cardCount: 2 },
				]}
				onCreate={noop}
			/>,
		);

		expect(screen.getAllByRole("link").map((link) => link.textContent)).toEqual(
			["None 0 cards", "One 1 card", "Two 2 cards"],
		);
	});

	it("creates a Board from the New dialog", async () => {
		const onCreate = vi.fn(async () => {});
		await renderInRouter(
			<BoardList
				boards={[{ id: "1", name: "Home", cardCount: 0 }]}
				onCreate={onCreate}
			/>,
		);

		await userEvent.click(screen.getByRole("button", { name: "New" }));
		await userEvent.type(screen.getByLabelText("Name"), "Garden");
		await userEvent.click(screen.getByRole("button", { name: "Create" }));

		expect(onCreate).toHaveBeenCalledWith("Garden");
	});

	it("creates the first Board from the empty state's New board", async () => {
		const onCreate = vi.fn(async () => {});
		await renderInRouter(<BoardList boards={[]} onCreate={onCreate} />);

		await userEvent.click(screen.getByRole("button", { name: "New board" }));
		await userEvent.type(screen.getByLabelText("Name"), "Garden");
		await userEvent.click(screen.getByRole("button", { name: "Create" }));

		expect(onCreate).toHaveBeenCalledWith("Garden");
	});

	describe("Active and Archived tabs", () => {
		it("shows both tabs with Active chosen by default", async () => {
			await renderInRouter(<BoardList boards={[]} onCreate={noop} />);

			expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual([
				"Active",
				"Archived",
			]);
			expect(screen.getByRole("tab", { name: "Active" })).toHaveAttribute(
				"aria-selected",
				"true",
			);
		});

		it("asks to switch tabs when another is picked", async () => {
			const onTabChange = vi.fn();
			await renderInRouter(
				<BoardList boards={[]} onCreate={noop} onTabChange={onTabChange} />,
			);

			await userEvent.click(screen.getByRole("tab", { name: "Archived" }));

			expect(onTabChange).toHaveBeenCalledWith("archived");
		});

		it("on Archived, lists the Boards given with their Card counts, as links, and offers no New", async () => {
			await renderInRouter(
				<BoardList
					tab="archived"
					boards={[{ id: "1", name: "Old garden", cardCount: 3 }]}
					onCreate={noop}
				/>,
			);

			expect(screen.getByRole("tab", { name: "Archived" })).toHaveAttribute(
				"aria-selected",
				"true",
			);
			const link = screen.getByRole("link", { name: "Old garden 3 cards" });
			expect(link).toHaveAttribute("href", "/boards/1");
			expect(
				screen.queryByRole("button", { name: "New" }),
			).not.toBeInTheDocument();
		});

		it("on Archived with none, says so instead of offering New board", async () => {
			await renderInRouter(
				<BoardList tab="archived" boards={[]} onCreate={noop} />,
			);

			expect(screen.getByText("No archived boards.")).toBeInTheDocument();
			expect(screen.queryByText("No boards yet.")).not.toBeInTheDocument();
			expect(
				screen.queryByRole("button", { name: /New/ }),
			).not.toBeInTheDocument();
		});
	});
});
