import { notifyManager, QueryClientProvider } from "@tanstack/react-query";
import {
	act,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import userEvent, { type UserEvent } from "@testing-library/user-event";
import { toast } from "sonner";
import { afterEach, describe, expect, it, vi } from "vitest";

import { getActivity } from "#/features/activity/activity.functions";
import type { ActivityLine } from "#/features/activity/activity-line";
import { CardActivity } from "#/features/activity/CardActivity";
import { refreshView } from "#/features/board/board-queries";
import "#/features/cards/description-testing";
// Loaded up front: on a busy computer it takes longer than the first test waits.
import "#/features/cards/DescriptionEditor";
import "#/features/cards/FormattedText";
import { createQueryClient } from "#/query-client";
import { hasChangedComment } from "./comment-edits";
import { deleteCommentFn, editCommentFn } from "./comments.functions";

// Editing and deleting in the list, with a real cache and editor, and only the
// server stood in for.
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
vi.mock("./comments.functions");
vi.mock("#/features/activity/activity.functions");
vi.mock("#/features/board/boards.functions");

// As in CardActivity.test.tsx.
notifyManager.setScheduler(queueMicrotask);

afterEach(() => vi.resetAllMocks());

const comment = (id: string, to: string): ActivityLine => ({
	id,
	kind: "comment",
	userName: "Ada Lovelace",
	from: null,
	to,
	at: new Date(),
	edited: false,
});
const created: ActivityLine = {
	...comment("created", ""),
	kind: "created",
	to: null,
};

/** A list that the server holds in `now`, and saves to it that wait. */
async function open(...comments: ActivityLine[]) {
	const server = { now: [...comments, created] };
	vi.mocked(getActivity).mockImplementation((async ({
		data,
	}: {
		data: { show: string };
	}) => ({
		lines: server.now.filter(({ kind }) =>
			data.show === "all"
				? true
				: (kind === "comment") === (data.show === "comments"),
		),
		older: null,
	})) as never);
	const calls: Array<{
		data: unknown;
		save: () => Promise<void>;
		fail: () => Promise<void>;
	}> = [];
	const hold = (({ data }: { data: unknown }) =>
		new Promise<void>((resolve, reject) => {
			calls.push({
				data,
				save: () => act(async () => resolve()),
				fail: () => act(async () => reject(new Error("down"))),
			});
		})) as never;
	vi.mocked(editCommentFn).mockImplementation(hold);
	vi.mocked(deleteCommentFn).mockImplementation(hold);
	const client = createQueryClient();
	render(
		<QueryClientProvider client={client}>
			<CardActivity boardId="b1" cardId="c1" />
		</QueryClientProvider>,
	);
	await waitFor(() => expect(items()).toHaveLength(server.now.length));
	return {
		server,
		calls,
		user: userEvent.setup(),
		isChanged: () => hasChangedComment(client, "c1"),
		refresh: () =>
			act(async () => {
				await refreshView(client, { boardId: "b1" });
				await new Promise((done) => setTimeout(done, 5));
			}),
	};
}

const list = () => screen.getByRole("list", { name: /comments/ });
const items = () => [...list().children].map((item) => item as HTMLElement);
const item = (index: number) => {
	const found = items()[index];
	if (!found) throw new Error(`no line ${index}`);
	return found;
};
const actions = (index: number) =>
	within(item(index)).getByRole("button", { name: "Comment actions" });
const box = () => screen.findByRole("textbox", { name: "Edit comment" });
const noBox = () =>
	expect(screen.queryByRole("textbox", { name: "Edit comment" })).toBeNull();
const button = (name: string) => screen.getByRole("button", { name });
async function pick(user: UserEvent, index: number, name: string) {
	await user.click(actions(index));
	await user.click(screen.getByRole("menuitem", { name }));
}
/** Picks Edit, and waits for the box to have the focus. */
async function edit(user: UserEvent, index: number) {
	await pick(user, index, "Edit");
	await waitFor(async () => expect(await box()).toHaveFocus());
}

describe("editing a comment", () => {
	it("saves the new text, shows it at once with “edited”, and keeps its place", async () => {
		const { user, calls } = await open(
			comment("3", "Two"),
			comment("2", "Use **the** fork"),
		);
		await edit(user, 1);
		expect(await box()).toHaveTextContent("Use the fork");
		expect((await box()).querySelector("strong")).toHaveTextContent("the");

		await user.keyboard(" now");
		await user.click(button("Save"));
		expect(calls.map(({ data }) => data)).toEqual([
			{ commentId: "2", body: "Use **the** fork now" },
		]);
		// Whatever the server's next list says, which here is late.
		vi.mocked(getActivity).mockReturnValue(new Promise(() => {}) as never);
		await calls[0]?.save();

		noBox();
		expect(item(1)).toHaveTextContent(/just now.* · edited.*Use the fork now/);
		expect(item(0)).not.toHaveTextContent("edited");
		expect(actions(1)).toHaveFocus();
	});

	it.each(["Control", "Meta"])("saves with %s and Enter", async (key) => {
		const { user, calls } = await open(comment("2", "One"));
		await edit(user, 0);

		await user.keyboard(`!{${key}>}{Enter}{/${key}}`);

		expect(calls.map(({ data }) => data)).toEqual([
			{ commentId: "2", body: "One!" },
		]);
		await calls[0]?.save();
		expect(actions(0)).toHaveFocus();
	});

	it.each([
		["never", "", ""],
		["and back", "x", "{Backspace}"],
		["only by a space at the end", "x", "{Backspace} "],
	])(
		"saves nothing when it changed %s, however the editor writes it",
		async (_, change, back) => {
			// The editor would write "- One".
			const { user, calls, isChanged } = await open(comment("2", "* One"));
			await edit(user, 0);
			if (change) {
				await user.keyboard(change);
				expect(isChanged()).toBe(true);
				// The box starts anew with its tab, from the changed text.
				await user.click(screen.getByRole("tab", { name: "Activity" }));
				await user.click(screen.getByRole("tab", { name: "Comments" }));
				await user.click(await box());
				document.getSelection()?.selectAllChildren(await box());
				document.getSelection()?.collapseToEnd();
				await user.keyboard(back);
			}
			expect(isChanged()).toBe(false);

			await user.click(button("Save"));

			noBox();
			expect(calls).toEqual([]);
			expect(item(0)).not.toHaveTextContent("edited");
			expect(actions(0)).toHaveFocus();
		},
	);

	it.each([
		["Cancel", (user: UserEvent) => user.click(button("Cancel"))],
		["Escape", (user: UserEvent) => user.keyboard("{Escape}")],
	])("%s leaves the comment as it was", async (_, cancel) => {
		const { user, calls, isChanged } = await open(comment("2", "One"));
		await edit(user, 0);
		await user.keyboard(" more");

		await cancel(user);

		noBox();
		expect(item(0)).toHaveTextContent(/One$/);
		expect(actions(0)).toHaveFocus();
		expect(calls).toEqual([]);
		expect(isChanged()).toBe(false);
	});

	it("Escape closes only the / menu while that is open", async () => {
		const { user } = await open(comment("2", "One"));
		await edit(user, 0);
		await user.keyboard("{Enter}/");
		await screen.findByRole("listbox", { name: "Formats" });

		await user.keyboard("{Escape}");
		expect(screen.queryByRole("listbox", { name: "Formats" })).toBeNull();
		expect(await box()).toHaveFocus();

		await user.keyboard("{Escape}");
		noBox();
	});

	it("doesn't save a blank one, or one that is too long", async () => {
		const { user, calls } = await open(comment("2", "x".repeat(10_000)));
		await edit(user, 0);
		await user.keyboard("yz");
		expect(screen.getByRole("alert")).toHaveTextContent(
			"2 characters too long. Shorten the comment to save it.",
		);
		await user.click(button("Save"));

		await user.click(await box());
		await user.keyboard("{Control>}a{/Control}{Backspace}");
		await waitFor(async () => expect(await box()).toHaveTextContent(/^$/));
		expect(button("Save")).toHaveAttribute("aria-disabled", "true");
		await user.click(button("Save"));

		expect(calls).toEqual([]);
	});

	it("keeps the box and its text when it can't be saved, and says so", async () => {
		const { user, calls } = await open(comment("2", "One"));
		await edit(user, 0);
		await user.keyboard(" more");
		await user.dblClick(button("Save"));
		expect(calls).toHaveLength(1);

		await calls[0]?.fail();

		expect(toast.error).toHaveBeenCalledExactlyOnceWith(
			"Couldn't save the comment. Try again.",
		);
		expect(await box()).toHaveTextContent("One more");
		await user.click(button("Save"));
		expect(calls).toHaveLength(2);
	});

	it("can't be cancelled once it saves", async () => {
		const { user, calls } = await open(comment("2", "One"));
		await edit(user, 0);
		await user.keyboard(" more{Control>}{Enter}{/Control}{Escape}");
		await user.click(button("Cancel"));
		expect(await box()).toHaveTextContent("One more");

		await calls[0]?.save();
		noBox();
	});

	it("goes back to the ⋯ button where a click focuses the line, as in Safari", async () => {
		const { user } = await open(comment("2", "One"));
		await edit(user, 0);

		act(() => item(0).focus());
		fireEvent.click(button("Cancel"));

		expect(actions(0)).toHaveFocus();
	});

	it("keeps what is typed on while it saves", async () => {
		const { user, calls, isChanged, server } = await open(comment("2", "One"));
		await edit(user, 0);
		await user.keyboard(" two{Control>}{Enter}{/Control} three");

		server.now = [{ ...comment("2", "One two"), edited: true }, created];
		await calls[0]?.save();

		expect(await box()).toHaveTextContent("One two three");
		expect(isChanged()).toBe(true);
		await user.keyboard("{Escape}");
		expect(item(0)).toHaveTextContent(/One two$/);
	});

	it("keeps the text through a refresh, also when the comment is gone from the list", async () => {
		const { user, server, refresh } = await open(
			comment("4", "Four"),
			comment("2", "Two"),
		);
		await edit(user, 1);
		await user.keyboard(" more");

		server.now = [comment("4", "Four"), comment("2", "Changed"), created];
		await refresh();
		expect(await box()).toHaveTextContent("Two more");
		expect(await box()).toHaveFocus();

		server.now = [comment("5", "Five"), comment("1", "One"), created];
		await refresh();
		expect(items()).toHaveLength(4);
		expect(within(item(1)).getByRole("textbox")).toHaveTextContent("Two more");
	});

	it("keeps the text when the tab changes, without taking the focus", async () => {
		const { user } = await open(comment("2", "One"));
		await edit(user, 0);
		await user.keyboard(" more");

		await user.click(screen.getByRole("tab", { name: "Activity" }));
		noBox();
		await user.click(screen.getByRole("tab", { name: "Comments" }));

		expect(await box()).toHaveTextContent("One more");
		await act(() => new Promise((done) => setTimeout(done, 20)));
		expect(screen.getByRole("tab", { name: "Comments" })).toHaveFocus();
	});

	it("can edit two at once", async () => {
		const { user, calls } = await open(
			comment("3", "Two"),
			comment("2", "One"),
		);
		await edit(user, 0);
		await user.keyboard("!");
		await pick(user, 1, "Edit");
		expect(
			screen.getAllByRole("textbox", { name: "Edit comment" }),
		).toHaveLength(2);

		await user.click(within(item(0)).getByRole("button", { name: "Save" }));

		expect(calls.map(({ data }) => data)).toEqual([
			{ commentId: "3", body: "Two!" },
		]);
	});

	it("is only offered on comments", async () => {
		await open(comment("2", "One"));

		expect(within(item(1)).queryByRole("button")).toBeNull();
	});
});

describe("deleting a comment", () => {
	const question = () =>
		screen.findByRole("alertdialog", { name: "Delete this comment?" });
	const confirm = async (user: UserEvent) =>
		user.click(
			within(await question()).getByRole("button", { name: "Delete" }),
		);

	it("asks first, and goes back to the ⋯ button when cancelled", async () => {
		const { user, calls } = await open(comment("2", "One"));
		await pick(user, 0, "Delete");

		await question();
		await user.click(button("Cancel"));

		await waitFor(() => expect(actions(0)).toHaveFocus());
		expect(calls).toEqual([]);
	});

	it("takes it out of the list, which gets the focus", async () => {
		const { user, calls } = await open(
			comment("3", "Two"),
			comment("2", "One"),
		);
		await pick(user, 0, "Delete");
		await confirm(user);
		await waitFor(() => expect(actions(0)).toHaveFocus());
		expect(calls.map(({ data }) => data)).toEqual([{ commentId: "3" }]);

		vi.mocked(getActivity).mockReturnValue(new Promise(() => {}) as never);
		await calls[0]?.save();

		expect(items()).toHaveLength(2);
		expect(item(0)).toHaveTextContent("One");
		expect(list()).toHaveFocus();
	});

	it("is asked of the server once, and closes a box opened meanwhile", async () => {
		const { user, calls, server } = await open(comment("2", "One"));
		for (let time = 0; time < 2; time++) {
			await pick(user, 0, "Delete");
			await confirm(user);
			await waitFor(() => expect(actions(0)).toHaveFocus());
		}
		await edit(user, 0);
		expect(calls).toHaveLength(1);

		server.now = [created];
		await calls[0]?.save();

		noBox();
		expect(items()).toHaveLength(1);
		expect(toast.error).not.toHaveBeenCalled();
	});

	it("says there are none after the last one, which gets the focus", async () => {
		const { user, calls, server } = await open(comment("2", "One"));
		await user.click(screen.getByRole("tab", { name: "Comments" }));
		await waitFor(() => expect(items()).toHaveLength(1));
		await pick(user, 0, "Delete");
		await confirm(user);
		await waitFor(() => expect(actions(0)).toHaveFocus());

		server.now = [created];
		await calls[0]?.save();

		expect(screen.getByText("No comments yet")).toHaveFocus();
	});

	it("keeps it when it can't be deleted, and says so", async () => {
		const { user, calls } = await open(comment("2", "One"));
		await pick(user, 0, "Delete");
		await confirm(user);

		await calls[0]?.fail();

		expect(toast.error).toHaveBeenCalledExactlyOnceWith(
			"Couldn't delete the comment. Try again.",
		);
		expect(item(0)).toHaveTextContent("One");
	});
});
