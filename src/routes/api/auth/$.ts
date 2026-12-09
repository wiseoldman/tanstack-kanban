import { createFileRoute } from "@tanstack/react-router";

import { getAuth } from "#/features/auth/server";

// Better Auth's endpoints (request a magic link, open it, sign out, ...).
const handle = async ({ request }: { request: Request }) =>
	(await getAuth()).handler(request);

export const Route = createFileRoute("/api/auth/$")({
	server: { handlers: { GET: handle, POST: handle } },
});
