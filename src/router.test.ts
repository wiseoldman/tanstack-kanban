import { describe, expect, it } from "vitest";

import { getRouter } from "./router";

describe("getRouter", () => {
	// Start calls getRouter once per server request, so a shared client would
	// hand one User's data to another.
	it("gives every router its own query client", () => {
		const first = getRouter().options.context.queryClient;
		const second = getRouter().options.context.queryClient;
		first.setQueryData(["settings"], "Ada's");

		expect(second).not.toBe(first);
		expect(second.getQueryData(["settings"])).toBeUndefined();
	});
});
