/** The User's theme choice. System follows the OS's `prefers-color-scheme`. */
export const THEMES = ["system", "light", "dark"] as const;
export type Theme = (typeof THEMES)[number];

/** Per browser, not per account (#156), so a cookie the server can read. */
export const THEME_COOKIE = "theme";
const ONE_YEAR = 60 * 60 * 24 * 365;

/** A cookie value as a Theme: anything unknown, or none, is System. */
export function parseTheme(value: string | undefined): Theme {
	return THEMES.find((theme) => theme === value) ?? "system";
}

/** The Theme in a `Cookie` header or `document.cookie` string. */
export function themeFromCookies(cookies: string): Theme {
	const prefix = `${THEME_COOKIE}=`;
	const pair = cookies.split("; ").find((cookie) => cookie.startsWith(prefix));
	return parseTheme(pair?.slice(prefix.length));
}

/** The `document.cookie` assignment that saves a Theme. */
export function themeCookie(theme: Theme): string {
	return `${THEME_COOKIE}=${theme}; path=/; max-age=${ONE_YEAR}; samesite=lax`;
}

/**
 * The class on <html> for a Theme. System has none: styles.css then follows
 * `prefers-color-scheme`, so even the server-rendered page, which can't know
 * the OS setting, shows the right colours before any script runs.
 */
export function themeClass(theme: Theme): Exclude<Theme, "system"> | undefined {
	return theme === "system" ? undefined : theme;
}
