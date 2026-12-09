import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { NoBoards } from "./NoBoards";

describe("NoBoards", () => {
	it("says there are no boards yet and points to New", () => {
		render(<NoBoards />);

		expect(screen.getByText("No boards yet.")).toBeInTheDocument();
		expect(
			screen.getByText("Create your first one with New."),
		).toBeInTheDocument();
	});
});
