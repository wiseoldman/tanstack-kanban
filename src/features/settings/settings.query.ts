import { queryOptions } from "@tanstack/react-query";

import { getSignInProviders } from "#/features/auth/auth.functions";

import { getSettings } from "./settings.functions";

/** What `/settings` shows: the User's settings and the providers this deploy offers. */
export const settingsQuery = queryOptions({
	queryKey: ["settings"],
	queryFn: async () => {
		const [settings, configured] = await Promise.all([
			getSettings(),
			getSignInProviders(),
		]);
		return { settings, configured };
	},
});
