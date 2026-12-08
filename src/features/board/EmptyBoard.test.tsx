import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { EmptyBoard } from "./EmptyBoard";

describe("EmptyBoard", () => {
	it("names the app and says there are no boards yet", () => {
		render(<EmptyBoard />);

		expect(
			screen.getByRole("heading", { level: 1, name: "TanStack Kanban" }),
		).toBeInTheDocument();
		expect(screen.getByText("No boards yet.")).toBeInTheDocument();
	});
});
