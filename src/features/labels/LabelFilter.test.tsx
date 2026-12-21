import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { LabelFilter } from "./LabelFilter";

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

/**
 * Renders the filter with `chosen` and never re-renders it, like a page
 * whose URL hasn't caught up yet. `result()` applies every change handed to
 * `onChange`, in order, to `chosen`, as the page does to the latest URL.
 */
function renderFilter(chosen: string[] = []) {
	const onChange = vi.fn<(update: (chosen: string[]) => string[]) => void>();
	render(<LabelFilter labels={labels} chosen={chosen} onChange={onChange} />);
	const result = () =>
		onChange.mock.calls.reduce((ids, [update]) => update(ids), chosen);
	return { result, user: userEvent.setup() };
}

const option = (name: string) => screen.getByRole("option", { name });

describe("LabelFilter", () => {
	it("chooses a Label, adding it to those already chosen", async () => {
		const { result, user } = renderFilter(["bugs"]);

		await user.click(screen.getByRole("button", { name: "Filter by label" }));
		await user.click(option("Weeds"));

		expect(result()).toEqual(["bugs", "weeds"]);
	});

	it("keeps every choice made before the page shows the first (#239)", async () => {
		const { result, user } = renderFilter();

		await user.click(screen.getByRole("button", { name: "Filter by label" }));
		await user.click(option("Weeds"));
		await user.click(option("Bugs"));

		expect(result()).toEqual(["weeds", "bugs"]);
	});

	it("shows which Labels are chosen, and unchooses one", async () => {
		const { result, user } = renderFilter(["bugs", "weeds"]);

		await user.click(screen.getByRole("button", { name: "Filter by label" }));
		expect(option("Bugs")).toHaveAttribute("data-checked", "true");
		await user.click(option("Bugs"));

		expect(result()).toEqual(["weeds"]);
	});

	it("says how many are chosen, and clears them", async () => {
		const { result, user } = renderFilter(["weeds"]);

		expect(
			screen.getByRole("button", { name: "Filter by label" }),
		).toHaveTextContent("Filter (1)");
		await user.click(screen.getByRole("button", { name: "Clear filter" }));

		expect(result()).toEqual([]);
	});

	it("offers no Clear filter when none is chosen", () => {
		renderFilter();

		expect(
			screen.queryByRole("button", { name: "Clear filter" }),
		).not.toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "Filter by label" }),
		).toHaveTextContent(/^Filter$/);
	});
});
