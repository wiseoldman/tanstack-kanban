import { createFileRoute } from "@tanstack/react-router";

import { BoardList } from "#/features/board/BoardList";
import { getBoards } from "#/features/board/boards.functions";

export const Route = createFileRoute("/")({
	loader: () => getBoards(),
	component: Home,
});

function Home() {
	return <BoardList boards={Route.useLoaderData()} />;
}
