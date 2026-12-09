import { afterEach, describe, expect, it, vi } from "vitest";

import { Route } from "./__root";

async function buildShaMeta() {
	const head = await Route.options.head?.({} as never);
	return head?.meta?.find((tag) => tag?.name === "build-sha");
}

describe("root route head", () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	// The release workflow reads this tag to prove production serves the
	// build that was smoke-tested on test.
	it("names the commit the build was made from", async () => {
		vi.stubGlobal("__BUILD_SHA__", "eb46e2c4223fcc203c4f8662336ab9c89eb51626");

		expect(await buildShaMeta()).toEqual({
			name: "build-sha",
			content: "eb46e2c4223fcc203c4f8662336ab9c89eb51626",
		});
	});

	it("says dev when the build has no commit", async () => {
		expect(await buildShaMeta()).toEqual({ name: "build-sha", content: "dev" });
	});
});
