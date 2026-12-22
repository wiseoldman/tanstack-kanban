import { MutationObserver, onlineManager } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createQueryClient } from "./query-client";

describe("createQueryClient offline", () => {
	beforeEach(() => onlineManager.setOnline(false));
	afterEach(() => onlineManager.setOnline(true));

	it("fails a read at once instead of waiting for the connection", async () => {
		const queryFn = vi.fn().mockRejectedValue(new Error("Failed to fetch"));

		await expect(
			createQueryClient().ensureQueryData({ queryKey: ["read"], queryFn }),
		).rejects.toThrow("Failed to fetch");
		expect(queryFn).toHaveBeenCalledOnce();
	});

	it("fails a change at once, and doesn't send it later", async () => {
		const client = createQueryClient();
		client.mount();
		const mutationFn = vi.fn().mockRejectedValue(new Error("Failed to fetch"));

		await expect(
			new MutationObserver(client, { mutationFn }).mutate(undefined),
		).rejects.toThrow("Failed to fetch");
		onlineManager.setOnline(true);
		await client.resumePausedMutations();

		expect(mutationFn).toHaveBeenCalledOnce();
		client.unmount();
	});
});
