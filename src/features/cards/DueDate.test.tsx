import { act, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DueDate } from "./DueDate";

const due = "2026-12-24";

/** What a screen reader hears, and so what the User reads. */
const said = () => screen.getByTestId("face").textContent;

function renderDueDate() {
	render(
		<div data-testid="face">
			<DueDate dueOn={due} />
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

	it("shows the day", () => {
		vi.setSystemTime(new Date(2026, 11, 20));
		renderDueDate();

		expect(said()).toBe("Due: 24 Dec");
	});

	it("says it is overdue once its day has passed", () => {
		vi.setSystemTime(new Date(2026, 11, 25, 9, 0));
		renderDueDate();

		expect(said()).toBe("Overdue: 24 Dec");
	});

	it("turns overdue within a minute of midnight on a page left open", () => {
		vi.setSystemTime(new Date(2026, 11, 24, 23, 59, 50));
		renderDueDate();
		expect(said()).toBe("Due: 24 Dec");

		act(() => {
			vi.advanceTimersByTime(70_000);
		});

		expect(said()).toBe("Overdue: 24 Dec");
	});

	it("leaves the date out of the server's HTML, which can't know the User's today", () => {
		vi.setSystemTime(new Date(2026, 11, 25));

		const html = renderToString(<DueDate dueOn={due} />);

		expect(html).not.toMatch(/Dec|Overdue/);
	});
});
