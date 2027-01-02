import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { CurrentWorkspace } from "./CurrentWorkspace";
import { currentWorkspaceQuery } from "./workspace-queries";

function renderWith(name: string) {
	const queryClient = new QueryClient({
		defaultOptions: { queries: { staleTime: Infinity } },
	});
	queryClient.setQueryData(currentWorkspaceQuery.queryKey, { id: "w1", name });
	render(
		<QueryClientProvider client={queryClient}>
			<CurrentWorkspace />
		</QueryClientProvider>,
	);
}

describe("CurrentWorkspace", () => {
	it.each([
		["Personal", "P"],
		["work", "W"],
		["😀 fun", "😀"],
	])("shows %s with its initial %s", (name, initial) => {
		renderWith(name);

		expect(screen.getByText(name)).toBeInTheDocument();
		const badge = screen.getByText(initial);
		// The name says it; the initial is only for the eye.
		expect(badge).toHaveAttribute("aria-hidden", "true");
		expect(screen.getByText("Workspace:")).toBeInTheDocument();
	});
});
