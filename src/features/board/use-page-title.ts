import { useEffect } from "react";

/**
 * Keeps the browser's title on `title`. A route's `head` sets it when the page
 * loads, but doesn't run again when the cached data changes, as on a rename.
 */
export function usePageTitle(title: string): void {
	useEffect(() => {
		document.title = title;
	}, [title]);
}
