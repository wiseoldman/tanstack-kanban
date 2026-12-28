import { notifyManager, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";

import { refreshView } from "#/features/board/board-queries";
import { createQueryClient } from "#/query-client";

import "#/features/cards/description-testing";

import { ActivityTabProvider } from "./ActivityTabProvider";
import { getActivity } from "./activity.functions";
import type { ActivityLine, ActivityPage, ActivityShow } from "./activity-line";
import { CardActivity } from "./CardActivity";

// The list with a real cache, and only the server stood in for.
vi.mock("./activity.functions");
vi.mock("#/features/board/boards.functions");
vi.mock("#/features/comments/comments.functions");

// Not on a timer, as by default: on a busy computer that can come after the
// wait in `serve`, and the list would not be there yet.
notifyManager.setScheduler(queueMicrotask);

afterEach(() => {
	vi.useRealTimers();
	vi.resetAllMocks();
});

const line = (values: Partial<ActivityLine>): ActivityLine => ({
	id: "1",
	kind: "created",
	userName: "Ada Lovelace",
	from: null,
	to: null,
	at: new Date(),
	edited: false,
	...values,
});
/** Lines of titles, from "Title <from>" down. */
const titles = (from: number, count: number) =>
	Array.from({ length: count }, (_, i) =>
		line({
			id: `${from - i}`,
			kind: "title",
			from: "Old",
			to: `Title ${from - i}`,
		}),
	);

/** Holds the server's answers until they are given. */
function serve() {
	const calls: Array<{
		show: ActivityShow;
		before: number | undefined;
		answer: (page: ActivityPage) => Promise<void>;
		fail: () => Promise<void>;
	}> = [];
	vi.mocked(getActivity).mockImplementation(
		(({ data }: { data: { show: ActivityShow; before?: number } }) =>
			new Promise((resolve, reject) => {
				const settle = (how: () => void) =>
					act(async () => {
						how();
						await new Promise((done) => setTimeout(done, 5));
					});
				calls.push({
					show: data.show,
					before: data.before,
					answer: (page) => settle(() => resolve(page)),
					fail: () => settle(() => reject(new Error("down"))),
				});
			})) as never,
	);
	return calls;
}
type Call = ReturnType<typeof serve>[number];
const nth = (calls: Call[], index: number): Call => {
	const call = calls[index];
	if (!call) throw new Error(`the server got ${calls.length} calls`);
	return call;
};

function show(client = createQueryClient()) {
	const { unmount } = render(
		<QueryClientProvider client={client}>
			<CardActivity boardId="b1" cardId="c1" />
		</QueryClientProvider>,
	);
	return {
		client,
		close: unmount,
		user: userEvent.setup(),
		refresh: () => refreshView(client, { boardId: "b1" }),
	};
}

const region = () =>
	screen.getByRole("region", { name: "Comments and activity" });
const items = () =>
	within(region())
		.getAllByRole("listitem")
		.map((item) => item.querySelector("p")?.textContent ?? "");
const button = (name: string) => screen.getByRole("button", { name });

describe("CardActivity", () => {
	it.each([
		[{ kind: "created" }, "created the card"],
		[
			{ kind: "title", from: "Dig", to: "Dig beds" },
			"renamed the card from Dig to Dig beds",
		],
		[{ kind: "description" }, "changed the description"],
		[
			{ kind: "column", from: "To do", to: "Done" },
			"moved the card from To do to Done",
		],
		[{ kind: "label-added", to: "Bug" }, "added the label Bug"],
		[{ kind: "label-removed", from: "Bug" }, "removed the label Bug"],
		[{ kind: "due-date", to: "2027-06-17" }, "set the due date to 17 Jun 2027"],
		[
			{ kind: "due-date", from: "2027-06-17", to: "2027-07-01" },
			"changed the due date to 1 Jul 2027",
		],
		[{ kind: "due-date", from: "2027-06-17" }, "removed the due date"],
	] satisfies Array<[Partial<ActivityLine>, string]>)(
		"says %o as “%s”",
		async (values, text) => {
			const calls = serve();
			show();

			await nth(calls, 0).answer({ lines: [line(values)], older: null });

			expect(items()[0]).toMatch(`Ada Lovelace ${text} just now`);
			expect(screen.queryByRole("button", { name: /older|again/ })).toBeNull();
		},
	);

	it("says how long ago, with the exact time on hover and for screen readers", async () => {
		// Only the date: a day is a full one 24 hours later, so what it says
		// would otherwise depend on when this runs.
		vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 28, 9) });
		const calls = serve();
		show();
		const at = new Date(2026, 11, 10, 0, 5);

		await nth(calls, 0).answer({ lines: [line({ at })], older: null });

		const time = region().querySelector("time");
		expect(time).toHaveTextContent(/^18 days ago, \d+ \w+ \d{4}, 00:05$/);
		expect(time?.title).toMatch(/^\d+ \w+ \d{4}, 00:05$/);
		expect(time?.dateTime).toBe(at.toISOString());
	});

	it("shows a change made while it is open", async () => {
		const calls = serve();
		const { refresh } = show();
		await nth(calls, 0).answer({ lines: titles(1, 1), older: null });

		act(() => void refresh());
		await nth(calls, 1).answer({ lines: titles(2, 2), older: null });

		expect(items()).toHaveLength(2);
		expect(items()[0]).toContain("Title 2");
	});

	it("shows a change made while it first loads", async () => {
		const calls = serve();
		const { refresh } = show();

		// The first load may have been read before the change.
		act(() => void refresh());
		await nth(calls, 0).answer({ lines: titles(1, 1), older: null });
		await nth(calls, 1).answer({ lines: titles(2, 2), older: null });

		expect(items()).toHaveLength(2);
	});

	it("doesn't make a change wait for it", async () => {
		serve();
		const { refresh } = show();

		// Never answered, so this would hang.
		await act(refresh);
	});

	it("loads older lines below, and goes on to the first when there are no more", async () => {
		const calls = serve();
		const { user } = show();
		await nth(calls, 0).answer({ lines: titles(6, 2), older: 5 });

		await user.click(button("Show older"));
		expect(nth(calls, 1).before).toBe(5);
		await nth(calls, 1).answer({ lines: titles(4, 2), older: 3 });
		expect(items()).toHaveLength(4);
		expect(button("Show older")).toHaveFocus();

		await user.click(button("Show older"));
		await nth(calls, 2).answer({ lines: titles(2, 2), older: null });

		expect(items().map((text) => text.match(/Title \d/)?.[0])).toEqual(
			[6, 5, 4, 3, 2, 1].map((n) => `Title ${n}`),
		);
		expect(screen.queryByRole("button", { name: /older|again/ })).toBeNull();
		expect(screen.getAllByRole("listitem")[4]).toHaveFocus();
	});

	it("still loads older lines when a change refreshes it meanwhile", async () => {
		const calls = serve();
		const { user, refresh } = show();
		await nth(calls, 0).answer({ lines: titles(4, 2), older: 3 });

		await user.click(button("Show older"));
		act(() => void refresh());
		// The refresh took the place of the older lines, which come after it.
		await nth(calls, 2).answer({ lines: titles(5, 3), older: 3 });
		await waitFor(() => expect(calls).toHaveLength(4));
		await nth(calls, 3).answer({ lines: titles(2, 2), older: null });

		expect(items()).toHaveLength(5);
	});

	it("doesn't lose a change when older lines are asked for during its refresh", async () => {
		const calls = serve();
		const { user, refresh } = show();
		await nth(calls, 0).answer({ lines: titles(4, 2), older: 3 });

		act(() => void refresh());
		await user.click(button("Show older"));
		expect(calls).toHaveLength(2);
		await nth(calls, 1).answer({ lines: titles(5, 3), older: 3 });
		await nth(calls, 2).answer({ lines: titles(2, 2), older: null });

		expect(items()).toHaveLength(5);
	});

	it("says when it can't load, and tries again", async () => {
		const calls = serve();
		const { user } = show();
		await nth(calls, 0).fail();
		expect(screen.getByRole("alert")).toHaveTextContent(
			"Couldn't load the comments and activity.",
		);

		await user.click(button("Try again"));
		await nth(calls, 1).answer({ lines: titles(1, 1), older: null });

		expect(screen.queryByRole("alert")).toBeNull();
		expect(items()).toHaveLength(1);
		expect(screen.getByRole("listitem")).toHaveFocus();
	});

	it("doesn't bring up an old failure when the Card opens again", async () => {
		const calls = serve();
		const { client, close, user } = show();
		await nth(calls, 0).fail();
		await user.click(button("Try again"));
		await nth(calls, 1).answer({ lines: titles(1, 1), older: null });
		close();
		// It would only show until the lines are ready, so look at what went away.
		const gone: string[] = [];
		const watch = new MutationObserver((changes) => {
			for (const { removedNodes } of changes) {
				for (const node of removedNodes) gone.push(node.textContent ?? "");
			}
		});
		watch.observe(document.body, { childList: true, subtree: true });

		show(client);
		await waitFor(() => expect(items()).toHaveLength(1));

		watch.disconnect();
		expect(gone.join()).toContain("Loading");
		expect(gone.join()).not.toContain("Couldn't load");
	});

	it("keeps the newest lines when older ones can't load, and tries again", async () => {
		const calls = serve();
		const { user } = show();
		await nth(calls, 0).answer({ lines: titles(4, 2), older: 3 });

		await user.click(button("Show older"));
		await nth(calls, 1).fail();
		expect(screen.getByRole("alert")).toHaveTextContent(
			"Couldn't load older comments and activity.",
		);
		expect(items()).toHaveLength(2);

		await user.click(button("Try again"));
		await nth(calls, 2).answer({ lines: titles(2, 2), older: null });
		expect(items()).toHaveLength(4);
	});

	it("doesn't take the focus from where the User went meanwhile", async () => {
		const calls = serve();
		const { user } = show();
		await nth(calls, 0).answer({ lines: titles(4, 2), older: 3 });

		await user.click(button("Show older"));
		act(() => button("Show older").blur());
		await nth(calls, 1).answer({ lines: titles(2, 2), older: null });

		expect(items()).toHaveLength(4);
		expect(document.body).toHaveFocus();
	});

	describe("tabs", () => {
		const tab = (name: string) => screen.getByRole("tab", { name });
		const box = () => screen.queryByRole("button", { name: "Comment" });
		const comment = (body: string) =>
			line({ id: "9", kind: "comment", to: body });

		it("starts on All, and each tab asks for what it shows", async () => {
			const calls = serve();
			const { user } = show();
			expect(
				within(screen.getByRole("tablist", { name: "Show" }))
					.getAllByRole("tab")
					.map((each) => each.textContent),
			).toEqual(["All", "Activity", "Comments"]);
			expect(tab("All")).toHaveAttribute("aria-selected", "true");
			expect(nth(calls, 0).show).toBe("all");
			expect(box()).toBeInTheDocument();

			await user.click(tab("Activity"));
			expect(nth(calls, 1).show).toBe("activity");
			await nth(calls, 1).answer({ lines: titles(1, 1), older: null });
			expect(items()).toHaveLength(1);
			expect(box()).toBeNull();

			await user.click(tab("Comments"));
			expect(calls).toHaveLength(3);
			expect(nth(calls, 2).show).toBe("comments");
			await nth(calls, 2).answer({ lines: [comment("One")], older: null });
			expect(items()).toEqual([expect.stringContaining("Ada Lovelace")]);
			expect(box()).toBeInTheDocument();
		});

		describe("once one was picked", () => {
			afterEach(() => {
				// biome-ignore lint/suspicious/noDocumentCookie: as the app writes it.
				document.cookie = "activity_tab=; path=/; max-age=0";
			});
			/** Two Cards, of which one is open, on a page that started on `initial`. */
			const cards = (initial: ActivityShow) => {
				const client = createQueryClient();
				const card = (id: string) => (
					<QueryClientProvider client={client}>
						<ActivityTabProvider initial={initial}>
							<CardActivity key={id} boardId="b1" cardId={id} />
						</ActivityTabProvider>
					</QueryClientProvider>
				);
				const { rerender } = render(card("c1"));
				return { open: (id: string) => rerender(card(id)) };
			};

			it("opens on the saved tab, and asks for that list alone", () => {
				const calls = serve();
				cards("activity");

				expect(tab("Activity")).toHaveAttribute("aria-selected", "true");
				expect(calls.map((call) => call.show)).toEqual(["activity"]);
				expect(box()).toBeNull();
			});

			it("saves a pick at once, and opens the next Card on it", async () => {
				const calls = serve();
				const { open } = cards("all");
				const user = userEvent.setup();

				await user.click(tab("Comments"));
				expect(document.cookie).toContain("activity_tab=comments");
				await waitFor(() => expect(calls).toHaveLength(2));

				open("c2");
				expect(tab("Comments")).toHaveAttribute("aria-selected", "true");
				await waitFor(() => expect(calls).toHaveLength(3));
				expect(nth(calls, 2).show).toBe("comments");
			});

			it("is in the server's HTML", () => {
				const html = renderToString(
					<QueryClientProvider client={createQueryClient()}>
						<ActivityTabProvider initial="comments">
							<CardActivity boardId="b1" cardId="c1" />
						</ActivityTabProvider>
					</QueryClientProvider>,
				);
				const page = new DOMParser().parseFromString(html, "text/html");
				expect(
					page.querySelector('[role="tab"][aria-selected="true"]')?.textContent,
				).toBe("Comments");
			});
		});

		it("switches with the arrow keys", async () => {
			const calls = serve();
			const { user } = show();

			act(() => tab("All").focus());
			await user.keyboard("{ArrowRight}");

			expect(tab("Activity")).toHaveFocus();
			expect(tab("Activity")).toHaveAttribute("aria-selected", "true");
			await waitFor(() => expect(nth(calls, 1).show).toBe("activity"));
		});

		it("shows a comment formatted, with who wrote it and when", async () => {
			const calls = serve();
			show();

			await nth(calls, 0).answer({
				lines: [comment("Use the **fork**."), line({})],
				older: null,
			});

			expect((await screen.findByText("fork")).tagName).toBe("STRONG");
			expect(items()[0]).toMatch("Ada Lovelace just now");
			expect(items()[1]).toMatch("Ada Lovelace created the card just now");
		});

		it("shows 50 comments without starting an editor for any", async () => {
			const calls = serve();
			show();

			await nth(calls, 0).answer({
				lines: Array.from({ length: 50 }, (_, i) =>
					line({ id: `${i}`, kind: "comment", to: "**x** ".repeat(50) }),
				),
				older: null,
			});
			await waitFor(() =>
				expect(region().querySelectorAll("li strong")).toHaveLength(2500),
			);

			expect(region().querySelector("li [contenteditable]")).toBeNull();
		});

		it("says when there are no comments", async () => {
			const calls = serve();
			const { user } = show();
			await user.click(tab("Comments"));
			expect(screen.queryByText("No comments yet")).toBeNull();

			await nth(calls, 1).answer({ lines: [], older: null });

			expect(screen.getByText("No comments yet")).toBeInTheDocument();
		});
	});
});

it("has comments to read as Markdown when their formats can't load", async () => {
	// As on a new page, offline.
	vi.resetModules();
	vi.doMock("#/features/cards/FormattedText", () => {
		throw new Error("offline");
	});
	onTestFinished(() => vi.doUnmock("#/features/cards/FormattedText"));
	const fresh = await import("./CardActivity");
	const server = await import("./activity.functions");
	vi.mocked(server.getActivity).mockResolvedValue({
		lines: [line({ kind: "comment", to: "Use the **fork**" })],
		older: null,
	} as never);
	const query = await import("@tanstack/react-query");
	render(
		<query.QueryClientProvider client={createQueryClient()}>
			<fresh.CardActivity boardId="b1" cardId="c1" />
		</query.QueryClientProvider>,
	);

	expect(await screen.findByText("Use the **fork**")).toBeVisible();
});
