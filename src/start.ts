import { createCsrfMiddleware, createStart } from "@tanstack/react-start";

import { hideUnexpectedErrors } from "#/features/errors/hide-unexpected";

/**
 * TanStack Start checks server function calls for cross-site ones by itself
 * only while this file doesn't exist, so the same check is added back here.
 */
const refuseCrossSiteCalls = createCsrfMiddleware({
	filter: ({ handlerType }) => handlerType === "serverFn",
});

export const startInstance = createStart(() => ({
	requestMiddleware: [refuseCrossSiteCalls],
	functionMiddleware: [hideUnexpectedErrors],
}));
