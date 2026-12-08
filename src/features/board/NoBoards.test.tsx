import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { NoBoards } from "./NoBoards";

describe("NoBoards", () => {
	it("names the app and says there are no boards yet", () => {
		render(<NoBoards />);

		expect(
			screen.getByRole("heading", { level: 1, name: "TanStack Kanban" }),
		).toBeInTheDocument();
		expect(screen.getByText("No boards yet.")).toBeInTheDocument();
	});
});
