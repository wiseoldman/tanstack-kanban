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

function renderFilter(chosen: string[] = []) {
	const onChange = vi.fn();
	render(<LabelFilter labels={labels} chosen={chosen} onChange={onChange} />);
	return { onChange, user: userEvent.setup() };
}

const option = (name: string) => screen.getByRole("option", { name });

describe("LabelFilter", () => {
	it("chooses a Label, adding it to those already chosen", async () => {
		const { onChange, user } = renderFilter(["bugs"]);

		await user.click(screen.getByRole("button", { name: "Filter by label" }));
		await user.click(option("Weeds"));

		expect(onChange).toHaveBeenCalledWith(["bugs", "weeds"]);
	});

	it("shows which Labels are chosen, and unchooses one", async () => {
		const { onChange, user } = renderFilter(["bugs", "weeds"]);

		await user.click(screen.getByRole("button", { name: "Filter by label" }));
		expect(option("Bugs")).toHaveAttribute("data-checked", "true");
		await user.click(option("Bugs"));

		expect(onChange).toHaveBeenCalledWith(["weeds"]);
	});

	it("says how many are chosen, and clears them", async () => {
		const { onChange, user } = renderFilter(["weeds"]);

		expect(
			screen.getByRole("button", { name: "Filter by label" }),
		).toHaveTextContent("Filter (1)");
		await user.click(screen.getByRole("button", { name: "Clear filter" }));

		expect(onChange).toHaveBeenCalledWith([]);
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
