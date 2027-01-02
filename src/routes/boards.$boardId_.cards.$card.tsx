import { createFileRoute, notFound, useRouter } from "@tanstack/react-router";

import { BoardCardPage, cardPageTitle } from "#/features/board/BoardCardPage";
import { boardQuery, loadQuery } from "#/features/board/board-queries";
import { findCardByIdentifier } from "#/features/cards/card-identifier";
import { loadFormats } from "#/features/cards/DescriptionText";
import { showWorkspace } from "#/features/workspaces/workspace-queries";

// The trailing underscore in the file's name keeps this page out of the
// Board's route, which would render the Board around it.
export const Route = createFileRoute("/boards/$boardId_/cards/$card")({
	loader: {
		handler: async ({ context: { queryClient }, params, preload }) => {
			const formats = loadFormats();
			const view = await loadQuery(queryClient, boardQuery(params.boardId));
			// So that the server's page has the description formatted. In the
			// browser the page doesn't wait: a placeholder shows until then.
			if (typeof window === "undefined") await formats;
			const card = view && findCardByIdentifier(view.cards, params.card);
			// A 404, whatever is missing. The page tells the User which, from
			// what they may see: another User's Board looks like a missing one.
			if (!card) throw notFound();
			if (!preload) await showWorkspace(queryClient, view.workspaceId);
			return { title: cardPageTitle(card) };
		},
		// As on the Board: never show the Card from before a change.
		staleReloadMode: "blocking",
	},
	head: ({ loaderData }) => ({
		meta: [{ title: loaderData?.title ?? cardPageTitle(undefined) }],
	}),
	component: CardRoute,
	notFoundComponent: CardRoute,
});

function CardRoute() {
	const { boardId, card } = Route.useParams();
	const router = useRouter();
	return (
		<BoardCardPage
			boardId={boardId}
			identifier={card}
			leave={() =>
				router.navigate({
					to: "/boards/$boardId",
					params: { boardId },
					// Back must not lead to the deleted Card.
					replace: true,
					ignoreBlocker: true,
				})
			}
		/>
	);
}
