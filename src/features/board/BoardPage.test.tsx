import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { BoardNotFound, BoardPage } from "./BoardPage";

describe("BoardPage", () => {
	it("shows the Board's name", () => {
		render(<BoardPage board={{ name: "Garden" }} />);

		expect(
			screen.getByRole("heading", { level: 1, name: "Garden" }),
		).toBeInTheDocument();
	});
});

describe("BoardNotFound", () => {
	it("says the Board was not found", () => {
		render(<BoardNotFound />);

		expect(
			screen.getByRole("heading", { level: 1, name: "Board not found" }),
		).toBeInTheDocument();
	});
});
