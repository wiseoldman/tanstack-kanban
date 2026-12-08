import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { BoardList } from "./BoardList";

describe("BoardList", () => {
	it("says there are no Boards when the list is empty", () => {
		render(<BoardList boards={[]} />);

		expect(screen.getByText("No boards yet.")).toBeInTheDocument();
		expect(screen.queryByRole("list")).not.toBeInTheDocument();
	});

	it("lists each Board by name", () => {
		render(
			<BoardList
				boards={[
					{ id: "1", name: "Home renovation" },
					{ id: "2", name: "Garden" },
				]}
			/>,
		);

		expect(
			screen.getAllByRole("listitem").map((item) => item.textContent),
		).toEqual(["Home renovation", "Garden"]);
		expect(screen.queryByText("No boards yet.")).not.toBeInTheDocument();
	});
});
