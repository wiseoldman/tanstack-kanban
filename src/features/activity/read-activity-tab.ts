import { createIsomorphicFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";

import {
	ACTIVITY_TAB_COOKIE,
	activityTabFromCookies,
	parseActivityTab,
} from "./activity-tab";

/**
 * The saved tab: from the request on the server and `document.cookie` in the
 * browser, so the server renders the tab the page hydrates into.
 */
export const readActivityTab = createIsomorphicFn()
	.server(() => parseActivityTab(getCookie(ACTIVITY_TAB_COOKIE)))
	.client(() => activityTabFromCookies(document.cookie));
