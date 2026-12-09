import { magicLinkClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";

let client: ReturnType<typeof create> | undefined;

function create() {
	// No baseURL: in the browser it talks to this site's /api/auth.
	return createAuthClient({ plugins: [magicLinkClient()] });
}

/** Better Auth's browser client. Call it from event handlers only. */
export function authClient() {
	client ??= create();
	return client;
}
