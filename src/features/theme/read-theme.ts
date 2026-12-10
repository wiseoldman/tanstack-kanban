import { createIsomorphicFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";

import { parseTheme, THEME_COOKIE, themeFromCookies } from "./theme";

/**
 * The saved Theme: from the request on the server and `document.cookie` in
 * the browser, so the server renders the theme the page hydrates into.
 */
export const readTheme = createIsomorphicFn()
	.server(() => parseTheme(getCookie(THEME_COOKIE)))
	.client(() => themeFromCookies(document.cookie));
