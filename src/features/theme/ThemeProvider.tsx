import { createContext, type ReactNode, useContext, useState } from "react";

import { type Theme, themeClass, themeCookie } from "./theme";

type ThemeContextValue = {
	theme: Theme;
	setTheme: (theme: Theme) => void;
};

// Outside a ThemeProvider (unit tests of other features) the theme is System
// and a pick does nothing.
const ThemeContext = createContext<ThemeContextValue>({
	theme: "system",
	setTheme: () => {},
});

/**
 * Holds the User's Theme, starting from the cookie the root route read
 * (`readTheme`). A pick applies at once and is saved in the cookie, so the
 * next server render starts from it.
 */
export function ThemeProvider({
	initial,
	children,
}: {
	initial: Theme;
	children: ReactNode;
}) {
	const [theme, setThemeState] = useState(initial);
	function setTheme(next: Theme) {
		// biome-ignore lint/suspicious/noDocumentCookie: the Cookie Store API isn't in every browser yet (as in sidebar.tsx).
		document.cookie = themeCookie(next);
		setThemeState(next);
	}
	return (
		<ThemeContext.Provider value={{ theme, setTheme }}>
			{children}
		</ThemeContext.Provider>
	);
}

export function useTheme(): ThemeContextValue {
	return useContext(ThemeContext);
}

/** The page's <html>, carrying the Theme's class (styles.css). */
export function ThemedHtml({ children }: { children: ReactNode }) {
	const { theme } = useTheme();
	return (
		<html lang="en" className={themeClass(theme)}>
			{children}
		</html>
	);
}
