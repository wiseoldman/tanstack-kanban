import { act, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DueDate } from "./DueDate";

const due = new Date(2026, 11, 24, 17, 0);

/** What a screen reader hears, and so what the User reads. */
const said = () => screen.getByTestId("face").textContent;

function renderDueDate() {
	render(
		<div data-testid="face">
			<DueDate dueAt={due} />
		</div>,
	);
}

describe("DueDate", () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});
	afterEach(() => {
		vi.useRealTimers();
	});

	it("shows the day and time", () => {
		vi.setSystemTime(new Date(2026, 11, 20));
		renderDueDate();

		expect(said()).toBe("Due: 24 Dec, 17:00");
	});

	it("says it is overdue once it has passed", () => {
		vi.setSystemTime(new Date(2026, 11, 24, 18, 0));
		renderDueDate();

		expect(said()).toBe("Overdue: 24 Dec, 17:00");
	});

	it("turns overdue within a minute on a page left open", () => {
		vi.setSystemTime(new Date(2026, 11, 24, 16, 59, 50));
		renderDueDate();
		expect(said()).toBe("Due: 24 Dec, 17:00");

		act(() => {
			vi.advanceTimersByTime(70_000);
		});

		expect(said()).toBe("Overdue: 24 Dec, 17:00");
	});

	it("leaves the date out of the server's HTML, which can't know the time zone", () => {
		vi.setSystemTime(new Date(2026, 11, 24, 18, 0));

		const html = renderToString(<DueDate dueAt={due} />);

		expect(html).not.toMatch(/Dec|17:00|Overdue/);
	});
});
