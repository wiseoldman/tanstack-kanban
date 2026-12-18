import { Link } from "@tanstack/react-router";

import {
	EMPTY_CLASSES,
	LIST_CLASSES,
	ListPage,
	ROW_LINK_CLASSES,
} from "#/components/ListPage";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "#/components/ui/tabs";

import { NewBoardDialog, type TemplateChoice } from "./NewBoardDialog";
import { NoBoards } from "./NoBoards";
import type { BoardWithCardCount } from "./queries";

/** The tabs of `/`: the active Boards, or the archived ones. */
export type BoardsTab = "active" | "archived";

/**
 * `/`: the Active and Archived tabs, with `tab` chosen, over the User's
 * Boards in that tab, in the order given, each linking to its page and
 * showing how many Cards it holds. Picking a tab asks `onTabChange` to show
 * it. On Active, New creates a Board, blank or from one of `templates`;
 * with none, the empty state says so and carries the only New board button.
 * Archived offers no New, and with none says so.
 */
export function BoardList({
	tab = "active",
	onTabChange = () => {},
	boards,
	onCreate,
	templates,
}: {
	tab?: BoardsTab;
	onTabChange?: (tab: BoardsTab) => void;
	boards: ReadonlyArray<Pick<BoardWithCardCount, "id" | "name" | "cardCount">>;
	onCreate: (name: string, templateId?: string) => Promise<void>;
	templates?: ReadonlyArray<TemplateChoice>;
}) {
	return (
		<ListPage
			title="Boards"
			action={
				tab === "active" &&
				boards.length > 0 && (
					<NewBoardDialog onCreate={onCreate} templates={templates} />
				)
			}
		>
			<Tabs
				value={tab}
				onValueChange={(value) => onTabChange(value as BoardsTab)}
				className="gap-4"
			>
				{/* Thumb-sized on phones, like the header's New. */}
				<TabsList
					aria-label="Boards to show"
					className="group-data-horizontal/tabs:h-11 md:group-data-horizontal/tabs:h-8"
				>
					<TabsTrigger value="active" className="px-4 md:px-3">
						Active
					</TabsTrigger>
					<TabsTrigger value="archived" className="px-4 md:px-3">
						Archived
					</TabsTrigger>
				</TabsList>
				<TabsContent value="active">
					{boards.length === 0 ? (
						<NoBoards onCreate={onCreate} templates={templates} />
					) : (
						<Boards boards={boards} />
					)}
				</TabsContent>
				<TabsContent value="archived">
					{boards.length === 0 ? (
						<div className={EMPTY_CLASSES}>
							<p className="font-medium">No archived boards.</p>
							<p className="mt-1 max-w-prose text-muted-foreground text-sm">
								Archive a board from its ⋯ menu to tidy it away here. It stays
								editable.
							</p>
						</div>
					) : (
						<Boards boards={boards} />
					)}
				</TabsContent>
			</Tabs>
		</ListPage>
	);
}

/** The rows of the list: each Board's name and Card count, as a link to its page. */
function Boards({
	boards,
}: {
	boards: ReadonlyArray<Pick<BoardWithCardCount, "id" | "name" | "cardCount">>;
}) {
	return (
		<ul className={LIST_CLASSES}>
			{boards.map((board) => (
				<li key={board.id}>
					<Link
						to="/boards/$boardId"
						params={{ boardId: board.id }}
						className={ROW_LINK_CLASSES}
					>
						<span className="min-w-0 truncate font-medium">{board.name}</span>{" "}
						<span className="shrink-0 text-muted-foreground text-sm tabular-nums">
							{describeCardCount(board.cardCount)}
						</span>
					</Link>
				</li>
			))}
		</ul>
	);
}

/** "0 cards", "1 card", "12 cards". */
function describeCardCount(n: number): string {
	return `${n} ${n === 1 ? "card" : "cards"}`;
}
