import { ACTIVITY_SHOWS, type ActivityShow } from "./activity-line";

/** Per browser, not per account (#329), so a cookie the server can read. */
export const ACTIVITY_TAB_COOKIE = "activity_tab";
const ONE_YEAR = 60 * 60 * 24 * 365;

/** A cookie value as a tab: anything unknown, or none, is All. */
export function parseActivityTab(value: string | undefined): ActivityShow {
	return ACTIVITY_SHOWS.find((show) => show === value) ?? "all";
}

/** The tab in a `document.cookie` string. */
export function activityTabFromCookies(cookies: string): ActivityShow {
	const prefix = `${ACTIVITY_TAB_COOKIE}=`;
	const pair = cookies.split("; ").find((cookie) => cookie.startsWith(prefix));
	return parseActivityTab(pair?.slice(prefix.length));
}

/** The `document.cookie` assignment that saves a tab. */
export function activityTabCookie(show: ActivityShow): string {
	return `${ACTIVITY_TAB_COOKIE}=${show}; path=/; max-age=${ONE_YEAR}; samesite=lax`;
}
