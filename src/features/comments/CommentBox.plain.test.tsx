import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";

import { createQueryClient } from "#/query-client";

import { CommentBox } from "./CommentBox";
import { addCommentFn } from "./comments.functions";

vi.mock("./comments.functions");
vi.mock("#/features/activity/activity.functions");
vi.mock("#/features/board/boards.functions");
vi.mock("#/features/cards/DescriptionEditor", () => {
	throw new Error("offline");
});

it("is a plain text box when the editor can't load, and posts the same way", async () => {
	vi.mocked(addCommentFn).mockResolvedValue(undefined as never);
	const user = userEvent.setup();
	render(
		<QueryClientProvider client={createQueryClient()}>
			<CommentBox boardId="b1" cardId="c1" />
		</QueryClientProvider>,
	);

	const box = await screen.findByPlaceholderText("Write a comment…");
	expect(box.tagName).toBe("TEXTAREA");
	await user.type(box, "One{Enter}**two**{Control>}{Enter}{/Control}");

	expect(addCommentFn).toHaveBeenCalledExactlyOnceWith({
		data: { cardId: "c1", body: "One\n**two**" },
	});
	expect(box).toHaveValue("");
	expect(box).toHaveFocus();
});
