import { createFileRoute } from "@tanstack/react-router";

import { previewTesterResponse } from "#/features/auth/preview-tester";
import { getAuth } from "#/features/auth/server";
import { authSettings } from "#/features/auth/settings";

// Preview deploys only: 404 everywhere else, 405 for anything but POST there
// (see previewTesterResponse). GET is routed too so it never says more.
const handler = ({ request }: { request: Request }) =>
	previewTesterResponse(request, authSettings(), getAuth);

export const Route = createFileRoute("/api/preview/tester-sign-in")({
	server: { handlers: { GET: handler, POST: handler } },
});
