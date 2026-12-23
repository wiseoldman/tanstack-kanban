import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
	BoardCalendar,
	type CalendarCard,
	type CalendarHandle,
} from "./BoardCalendar";

// jsdom applies no CSS, so the month grid and the phone's list both show here.
// e2e/board-calendar.spec.ts checks which one shows at which width.

beforeEach(() => {
	vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 22, 12) });
});
afterEach(() => {
	vi.useRealTimers();
});

const card = (id: string, dueOn: string | null): CalendarCard => ({
	id,
	title: `Card ${id}`,
	dueOn,
});

function renderCalendar(
	cards: CalendarCard[],
	props: { month?: string; filtered?: boolean } = {},
) {
	const onMonthChange = vi.fn();
	const onOpenCard = vi.fn();
	const ref = createRef<CalendarHandle>();
	render(
		<BoardCalendar
			ref={ref}
			cards={cards}
			onMonthChange={onMonthChange}
			onOpenCard={onOpenCard}
			{...props}
		/>,
	);
	/** The places focus can go back to for a Card, best first, by their text. */
	const placesOf = (cardId: string) =>
		ref.current?.placesOf(cardId).map((place) => place.textContent);
	return { onMonthChange, onOpenCard, placesOf, user: userEvent.setup() };
}

const grid = () => screen.getByRole("list", { name: "Days" });
const phoneList = () => screen.getByRole("list", { name: "Days with cards" });

/** A day of the grid, by its number. */
function dayCell(day: number): HTMLElement {
	const cell = grid().children[day - 1];
	if (!(cell instanceof HTMLElement)) throw new Error(`No day ${day}`);
	return cell;
}

const buttonsIn = (element: HTMLElement) =>
	within(element)
		.queryAllByRole("button")
		.map((button) => button.textContent);

describe("BoardCalendar", () => {
	it("opens on the current month, with today marked", () => {
		renderCalendar([]);

		expect(
			screen.getByRole("heading", { name: "December 2026" }),
		).toBeInTheDocument();
		expect(grid().children).toHaveLength(31);
		expect(dayCell(22)).toHaveTextContent("Tuesday 22 December, today");
		expect(screen.getAllByText(/, today/)).toHaveLength(1);
	});

	it("puts Cards on their days in the grid, the first and last included", () => {
		renderCalendar([
			card("a", "2026-12-01"),
			card("b", "2026-12-31"),
			card("c", "2027-01-01"),
			card("d", null),
		]);

		expect(buttonsIn(dayCell(1))).toEqual(["Card a, overdue"]);
		expect(buttonsIn(dayCell(31))).toEqual(["Card b"]);
		expect(buttonsIn(grid())).toHaveLength(2);
	});

	it("lists only the days with Cards for a phone", () => {
		renderCalendar([card("late", "2026-12-31"), card("now", "2026-12-22")]);

		expect(
			within(phoneList())
				.getAllByRole("heading")
				.map((h) => h.textContent),
		).toEqual(["Tuesday 22 DecemberToday", "Thursday 31 December"]);
		expect(buttonsIn(phoneList())).toEqual(["Card now", "Card late"]);
	});

	it("marks only passed days overdue", () => {
		renderCalendar([card("old", "2026-12-21"), card("now", "2026-12-22")]);

		expect(buttonsIn(dayCell(21))).toEqual(["Card old, overdue"]);
		expect(buttonsIn(dayCell(22))).toEqual(["Card now"]);
	});

	it("says how many more Cards a day has, and lists them all", async () => {
		const { user, onOpenCard } = renderCalendar(
			["a", "b", "c", "d"].map((id) => card(id, "2026-12-24")),
		);
		// Unmeasured, a day has two lines.
		expect(buttonsIn(dayCell(24))).toEqual([
			"Card a",
			"+3 more on Thursday 24 December",
		]);

		await user.click(screen.getByRole("button", { name: /^\+3 more/ }));
		const all = screen.getByRole("dialog", {
			name: "Cards due Thursday 24 December",
		});
		expect(buttonsIn(all)).toEqual(["Card a", "Card b", "Card c", "Card d"]);

		await user.click(within(all).getByRole("button", { name: "Card d" }));
		expect(onOpenCard).toHaveBeenCalledExactlyOnceWith("d");
		expect(all).not.toBeInTheDocument();
	});

	it("opens a Card", async () => {
		const { user, onOpenCard } = renderCalendar([card("a", "2026-12-24")]);

		await user.click(within(grid()).getByRole("button", { name: "Card a" }));

		expect(onOpenCard).toHaveBeenCalledExactlyOnceWith("a");
	});

	it("sends focus back to a Card, or to the “more” button that hides it", () => {
		const { placesOf } = renderCalendar([
			...["a", "b", "c"].map((id) => card(id, "2026-12-24")),
			card("later", "2027-01-02"),
			card("undated", null),
		]);

		// In the grid, then in the phone's list, which hides no Cards.
		const more = "+2 more on Thursday 24 December";
		expect(placesOf("a")).toEqual(["Card a", "Card a", more]);
		expect(placesOf("c")).toEqual(["Card c", more]);
		expect(placesOf("later")).toEqual([]);
		expect(placesOf("undated")).toEqual([]);
	});

	it("sends focus back to the “more” button whose list opened the Card", async () => {
		const { user, placesOf } = renderCalendar(
			["a", "b", "c"].map((id) => card(id, "2026-12-24")),
		);
		const more = "+2 more on Thursday 24 December";

		await user.click(screen.getByRole("button", { name: /^\+2 more/ }));
		const all = screen.getByRole("dialog");
		await user.click(within(all).getByRole("button", { name: "Card a" }));
		expect(placesOf("a")).toEqual([more, "Card a", "Card a"]);

		await user.click(within(grid()).getByRole("button", { name: "Card a" }));
		expect(placesOf("a")).toEqual(["Card a", "Card a", more]);
	});

	it("changes the month from the latest one asked for", async () => {
		const { user, onMonthChange } = renderCalendar([], { month: "2027-03" });
		expect(
			screen.getByRole("heading", { name: "March 2027" }),
		).toBeInTheDocument();
		/** What the last click makes of the month in the URL. */
		const change = (month: string | undefined) =>
			onMonthChange.mock.lastCall?.[0](month);

		await user.click(screen.getByRole("button", { name: "Next month" }));
		expect(change("2027-03")).toBe("2027-04");
		expect(change("2027-04")).toBe("2027-05");
		expect(change(undefined)).toBe("2027-01");

		await user.click(screen.getByRole("button", { name: "Previous month" }));
		expect(change("2027-03")).toBe("2027-02");
		expect(change(undefined)).toBe("2026-11");

		await user.click(screen.getByRole("button", { name: "Today" }));
		expect(change("2027-03")).toBeUndefined();
	});

	it("says when a month has no Cards", () => {
		renderCalendar([card("a", "2027-01-01")]);

		expect(
			screen.getByText("No cards are due in December 2026."),
		).toBeInTheDocument();
	});

	it("says when the Label filter leaves a month empty", () => {
		renderCalendar([], { filtered: true });

		expect(
			screen.getByText("No cards with these labels are due in December 2026."),
		).toBeInTheDocument();
	});

	it("leaves what only the browser knows out of the server's page", () => {
		const html = (month?: string) =>
			renderToString(
				<BoardCalendar
					cards={[card("a", "2026-12-01")]}
					month={month}
					onMonthChange={() => {}}
					onOpenCard={() => {}}
				/>,
			);

		expect(html()).not.toContain("2026");
		expect(html("2026-12")).toContain("Card a");
		expect(html("2026-12")).not.toMatch(/overdue"|, today|, overdue/);
	});
});
