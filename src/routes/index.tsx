import { createFileRoute, useRouter } from "@tanstack/react-router";

import { BoardList } from "#/features/board/BoardList";
import { getBoards, newBoard } from "#/features/board/boards.functions";

export const Route = createFileRoute("/")({
	loader: () => getBoards(),
	component: Home,
});

function Home() {
	const router = useRouter();

	async function create(name: string) {
		await newBoard({ data: { name } });
		await router.invalidate();
	}

	return <BoardList boards={Route.useLoaderData()} onCreate={create} />;
}
