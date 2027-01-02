import { queryOptions } from "@tanstack/react-query";

import { getCurrentWorkspace } from "./workspaces.functions";

/** The Workspace the User is in. */
export const currentWorkspaceQuery = queryOptions({
	queryKey: ["workspaces", "current"],
	queryFn: () => getCurrentWorkspace(),
});
