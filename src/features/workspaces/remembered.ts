import { createIsomorphicFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";

/** The cookie that remembers the Workspace last switched to in this browser. */
const WORKSPACE_COOKIE = "workspace_id";

/**
 * The remembered Workspace id, if any: from the request on the server and
 * `document.cookie` in the browser, so the server renders the Workspace the
 * page will hydrate into. It may name one that isn't the User's.
 */
export const readRememberedWorkspace = createIsomorphicFn()
	.server(() => getCookie(WORKSPACE_COOKIE))
	.client(() =>
		document.cookie
			.split("; ")
			.find((pair) => pair.startsWith(`${WORKSPACE_COOKIE}=`))
			?.slice(WORKSPACE_COOKIE.length + 1),
	);

export function rememberWorkspace(workspaceId: string): void {
	// biome-ignore lint/suspicious/noDocumentCookie: the Cookie Store API isn't in every browser, and the server reads this one.
	document.cookie = `${WORKSPACE_COOKIE}=${workspaceId}; path=/; max-age=31536000; samesite=lax`;
}
