import { useQuery } from "@tanstack/react-query";

import { currentWorkspaceQuery } from "./workspace-queries";

/**
 * The Workspace the User is in, for the sidebar: its initial and name. In the
 * collapsed rail only the initial shows; the name stays for screen readers
 * and as the hover text.
 */
export function CurrentWorkspace() {
	const { data } = useQuery(currentWorkspaceQuery);
	if (!data) return null;
	// By code points, so an emoji isn't cut in half.
	const [initial = ""] = data.name;
	return (
		<div
			data-slot="current-workspace"
			title={data.name}
			className="flex h-9 min-w-0 items-center gap-2 px-2 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0"
		>
			<span
				aria-hidden="true"
				className="flex size-6 shrink-0 items-center justify-center rounded-md bg-primary font-semibold text-primary-foreground text-xs"
			>
				{initial.toUpperCase()}
			</span>
			<span className="truncate font-medium text-sm group-data-[collapsible=icon]:sr-only">
				<span className="sr-only">Workspace: </span>
				{data.name}
			</span>
		</div>
	);
}
