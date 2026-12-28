import { QueryClientProvider } from "@tanstack/react-query";
import {
	act,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import userEvent, { type UserEvent } from "@testing-library/user-event";
import { toast } from "sonner";
import { afterEach, describe, expect, it, vi } from "vitest";

import { activityQuery } from "#/features/activity/activity.query";
import { limitError } from "#/features/board/limits";
import "#/features/cards/description-testing";
// Loaded up front: on a busy computer it takes longer than the first test waits.
import "#/features/cards/DescriptionEditor";
import { createQueryClient } from "#/query-client";

import { CommentBox } from "./CommentBox";
import { hasUnpostedComment } from "./comment-draft";
import { addCommentFn } from "./comments.functions";

// The box with a real cache and editor, and only the server stood in for.
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
vi.mock("./comments.functions");
vi.mock("#/features/activity/activity.functions");
vi.mock("#/features/board/boards.functions");

afterEach(() => vi.resetAllMocks());

/** Holds each post until it is answered. */
function serve() {
	const posts: Array<{
		body: string;
		save: () => Promise<void>;
		fail: (error?: Error) => Promise<void>;
	}> = [];
	vi.mocked(addCommentFn).mockImplementation(
		(({ data }: { data: { body: string } }) =>
			new Promise<void>((resolve, reject) => {
				posts.push({
					body: data.body,
					save: () => act(async () => resolve()),
					fail: (error = new Error("down")) => act(async () => reject(error)),
				});
			})) as never,
	);
	return posts;
}

function open(client = createQueryClient(), cardId = "c1") {
	const { unmount } = render(
		<QueryClientProvider client={client}>
			<CommentBox boardId="b1" cardId={cardId} />
		</QueryClientProvider>,
	);
	return { client, close: unmount, user: userEvent.setup() };
}

const box = () => screen.findByRole("textbox", { name: "Write a comment" });
const button = () => screen.getByRole("button", { name: "Comment" });
async function type(user: UserEvent, text: string) {
	await user.click(await box());
	await user.keyboard(text);
}

describe("CommentBox", () => {
	it("posts the text as Markdown and is empty again once it is saved", async () => {
		const posts = serve();
		const { client, user } = open();
		const list = activityQuery("b1", "c1", "all");
		client.setQueryData(list.queryKey, {
			pages: [{ lines: [], older: null }],
			pageParams: [undefined],
		});
		expect((await box()).querySelector("[data-placeholder]")).toHaveAttribute(
			"data-placeholder",
			"Write a comment…",
		);

		await type(user, "Use the **fork**");
		await user.click(button());

		expect(posts.map((post) => post.body)).toEqual(["Use the **fork**"]);
		expect(await box()).toHaveTextContent("Use the fork");
		await posts[0]?.save();
		expect(await box()).toHaveTextContent(/^$/);
		expect(button()).toHaveFocus();
		// The list is out of date now, so it loads again with the comment.
		expect(client.getQueryState(list.queryKey)?.isInvalidated).toBe(true);
	});

	it.each(["Control", "Meta"])("posts with %s and Enter", async (key) => {
		const posts = serve();
		const { user } = open();

		await type(user, `One{${key}>}{Enter}{/${key}}`);

		expect(posts.map((post) => post.body)).toEqual(["One"]);
		await posts[0]?.save();
		expect(await box()).toHaveFocus();
		expect(await box()).toHaveTextContent(/^$/);
	});

	it("posts once when Comment is pressed twice", async () => {
		const posts = serve();
		const { user } = open();
		await type(user, "One");

		await user.dblClick(button());

		expect(posts).toHaveLength(1);
		expect(button()).toHaveAttribute("aria-disabled", "true");
	});

	it("doesn't post a blank comment", async () => {
		const posts = serve();
		const { user } = open();
		await box();
		expect(button()).toHaveAttribute("aria-disabled", "true");

		await user.click(button());
		await type(user, "- {Control>}{Enter}{/Control}");

		expect(posts).toEqual([]);
	});

	it("says when it is too long, keeps all of it, and doesn't post it", async () => {
		const posts = serve();
		const { user } = open();
		fireEvent.paste(await box(), {
			clipboardData: {
				types: ["text/plain"],
				files: [],
				items: [],
				getData: (kind: string) =>
					kind === "text/plain" ? "x".repeat(10_002) : "",
			},
		});
		await user.click(button());

		expect(screen.getByRole("alert")).toHaveTextContent(
			"2 characters too long. Shorten the comment to post it.",
		);
		expect((await box()).textContent).toHaveLength(10_002);
		expect(posts).toEqual([]);
	});

	it("keeps the text when posting fails, says so, and can try again", async () => {
		const posts = serve();
		const { user } = open();
		await type(user, "One");
		await user.click(button());

		await posts[0]?.fail();

		expect(toast.error).toHaveBeenCalledExactlyOnceWith(
			"Couldn't post the comment. Try again.",
		);
		expect(await box()).toHaveTextContent("One");
		await user.click(button());
		expect(posts).toHaveLength(2);
	});

	it("names the limit when the User has too many", async () => {
		const posts = serve();
		const { user } = open();
		await type(user, "One");
		await user.click(button());

		await posts[0]?.fail(limitError("comments"));

		expect(toast.error).toHaveBeenCalledExactlyOnceWith(
			"You can have at most 5,000 comments across your cards.",
		);
	});

	it("keeps what is typed on while it posts, without what is posted", async () => {
		const posts = serve();
		const { user } = open();
		await type(user, "One{Control>}{Enter}{/Control} more");

		await posts[0]?.save();

		expect(await box()).toHaveTextContent(/^more$/);
		await user.keyboard(" to do");
		expect(await box()).toHaveTextContent(/^more to do$/);
	});

	it("has an unposted comment again when the Card reopens, for each Card apart", async () => {
		const { client, close, user } = open();
		await type(user, "On one");
		close();
		expect(hasUnpostedComment(client, "c1")).toBe(true);

		const other = open(client, "c2");
		expect(await box()).toHaveTextContent(/^$/);
		await type(other.user, "On two");
		other.close();

		open(client);
		expect(await box()).toHaveTextContent("On one");
	});

	it("is empty when the Card reopens after its comment was posted meanwhile", async () => {
		const posts = serve();
		const { client, close, user } = open();
		await type(user, "One{Control>}{Enter}{/Control}");
		close();
		const again = open(client);
		// Still on its way, so not to be posted again.
		await again.user.click(button());
		expect(posts).toHaveLength(1);

		await posts[0]?.save();

		await waitFor(async () => expect(await box()).toHaveTextContent(/^$/));
		expect(hasUnpostedComment(client, "c1")).toBe(false);
	});

	it("forgets it when signing out clears the cache, also while it posts", async () => {
		const posts = serve();
		const { client, close, user } = open();
		await type(user, "One{Control>}{Enter}{/Control}");
		close();

		client.clear();
		await posts[0]?.fail();

		expect(hasUnpostedComment(client, "c1")).toBe(false);
		open(client);
		expect(await box()).toHaveTextContent(/^$/);
	});
});
