import { createIsomorphicFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";

/** The cookie the sidebar writes on every toggle (src/components/ui/sidebar.tsx). */
const SIDEBAR_COOKIE = "sidebar_state";

/**
 * Whether the desktop sidebar was left expanded: true unless its cookie says
 * "false". It reads the request on the server and `document.cookie` in the
 * browser, so the server renders the state the page will hydrate into.
 */
export const readSidebarOpen = createIsomorphicFn()
	.server(() => getCookie(SIDEBAR_COOKIE) !== "false")
	.client(
		() => !document.cookie.split("; ").includes(`${SIDEBAR_COOKIE}=false`),
	);
