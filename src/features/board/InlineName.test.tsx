import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { InlineName } from "./InlineName";

/** Shows the name "Garden" and clicks it, ready to be renamed. */
async function startRenaming({ wrapsOnPhone = false } = {}) {
	const user = userEvent.setup();
	const onRename = vi.fn(async () => {});
	render(
		<InlineName
			name="Garden"
			label="Board name"
			maxLength={40}
			wrapsOnPhone={wrapsOnPhone}
			onRename={onRename}
		/>,
	);
	await user.click(screen.getByRole("button", { name: "Garden" }));
	return { user, onRename };
}

describe.each([false, true])("InlineName, wrapsOnPhone %s", (wrapsOnPhone) => {
	it("selects the whole name, and Enter saves what is typed over it", async () => {
		const { user, onRename } = await startRenaming({ wrapsOnPhone });

		await user.keyboard("Allotment{Enter}");

		expect(onRename).toHaveBeenCalledExactlyOnceWith("Allotment");
	});
});

it("saves a line break pasted into a wrapping name as a space", async () => {
	const { user, onRename } = await startRenaming({ wrapsOnPhone: true });

	await user.paste("Back\ngarden");
	await user.keyboard("{Enter}");

	expect(onRename).toHaveBeenCalledExactlyOnceWith("Back garden");
});
