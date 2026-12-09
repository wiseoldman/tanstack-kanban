import { createFileRoute } from "@tanstack/react-router";

import { outboxResponse } from "#/features/auth/outbox-endpoint";
import { authSettings } from "#/features/auth/settings";

// Dev and test only: answers 404 on every Vercel deploy (see outboxResponse).
export const Route = createFileRoute("/api/dev/outbox")({
	server: {
		handlers: {
			GET: ({ request }) => outboxResponse(request, authSettings()),
		},
	},
});
