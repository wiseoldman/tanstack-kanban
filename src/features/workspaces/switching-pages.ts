/**
 * Where switching Workspace goes from `pathname`: a Board, a Card or an own
 * Template is in one Workspace, so the page is left for its list. Undefined
 * for a page that every Workspace has.
 */
export function pageLeftBySwitching(
	pathname: string,
): "/" | "/templates" | undefined {
	if (pathname.startsWith("/boards/")) return "/";
	if (/^\/templates\/(?!builtin\/)./.test(pathname)) return "/templates";
	return undefined;
}
