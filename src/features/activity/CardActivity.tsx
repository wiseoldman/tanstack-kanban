import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import {
	type ReactNode,
	type Ref,
	useCallback,
	useDeferredValue,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";

import { Avatar, AvatarFallback } from "#/components/ui/avatar";
import { Button } from "#/components/ui/button";
import { Skeleton } from "#/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "#/components/ui/tabs";
import { ConfirmDelete } from "#/features/board/ConfirmDelete";
import { CHECK_EVERY_MS, onClockCheck } from "#/features/cards/clock-check";
import { DescriptionText, loadFormats } from "#/features/cards/DescriptionText";
import { fromDay } from "#/features/cards/due-date";
import { CommentBox } from "#/features/comments/CommentBox";
import { CommentMenu } from "#/features/comments/CommentMenu";
import {
	deleteCommentOrSay,
	dropEdits,
	startEdit,
	useEditedLines,
} from "#/features/comments/comment-edits";
import { EditComment } from "#/features/comments/EditComment";

import { useActivityTab } from "./ActivityTabProvider";
import { activityQuery } from "./activity.query";
import {
	ACTIVITY_SHOWS,
	type ActivityLine,
	type ActivityPage,
	type ActivityShow,
} from "./activity-line";
import { exactDay, exactTime, timeAgo } from "./time-ago";

const TABS: Record<
	ActivityShow,
	{
		tab: string;
		/** The list, in a sentence and as its name. */
		name: string;
	}
> = {
	all: { tab: "All", name: "comments and activity" },
	activity: { tab: "Activity", name: "activity" },
	comments: { tab: "Comments", name: "comments" },
};

/**
 * The comments on a Card on a Board and what happened to it, newest first, in
 * three tabs: both, or either alone. It opens on the tab picked last on any
 * Card. A box to write a comment is above the lists with comments, and a
 * comment can be edited and deleted where it is listed. Each list loads by
 * itself, only in the browser, so the Card never waits for it, and a failure
 * stays in this part, with Try again.
 */
export function CardActivity({
	boardId,
	cardId,
}: {
	boardId: string;
	cardId: string;
}) {
	const [show, setShow] = useActivityTab();
	// The old list stays until the new one is ready, instead of the page waiting
	// for it (see `Lines`).
	const listed = useDeferredValue(show);
	const client = useQueryClient();
	// Whoever closes the Card asks before a changed comment is lost
	// (`hasChangedComment`); it isn't there again when the Card next opens.
	useEffect(() => () => dropEdits(client, cardId), [client, cardId]);
	// Along with the comments, not after them.
	useEffect(() => void loadFormats(), []);
	return (
		<section aria-label="Comments and activity">
			<Tabs
				value={show}
				onValueChange={(next) => setShow(next as ActivityShow)}
				className="gap-3"
			>
				<TabsList aria-label="Show">
					{ACTIVITY_SHOWS.map((value) => (
						<TabsTrigger key={value} value={value} className="px-2.5">
							{TABS[value].tab}
						</TabsTrigger>
					))}
				</TabsList>
				{/* One panel, whichever tab is selected, so the editor stays when
				    only the list under it changes. */}
				<TabsContent
					value={show}
					tabIndex={undefined}
					className="flex min-w-0 flex-col gap-4"
				>
					{show !== "activity" && (
						<CommentBox boardId={boardId} cardId={cardId} />
					)}
					<Lines
						key={listed}
						boardId={boardId}
						cardId={cardId}
						show={listed}
						name={TABS[listed].name}
					/>
				</TabsContent>
			</Tabs>
		</section>
	);
}

/** The list of one tab, a page at a time. */
function Lines({
	boardId,
	cardId,
	show,
	name,
}: {
	boardId: string;
	cardId: string;
	show: ActivityShow;
	name: string;
}) {
	const query = useInfiniteQuery(activityQuery(boardId, cardId, show));
	const { isFetching, refetch, fetchNextPage } = query;
	// Formatting many long comments takes a while: deferred, it happens in
	// short steps, and the page stays quick meanwhile. Null: also when the
	// lines were loaded before, as when the Card opens again.
	const deferred = useDeferredValue(query.data, null);
	// But an edited or deleted comment shows at once, as little is formatted:
	// the old text would show for a moment after its box closes.
	const data =
		deferred && query.data && lineCount(query.data) <= lineCount(deferred)
			? query.data
			: deferred;
	const edited = useEditedLines(cardId);
	const loaded = data?.pages.flatMap((page) => page.lines);
	const lines =
		loaded && show !== "activity" ? withEdited(loaded, edited) : loaded;
	const hasOlder = data?.pages.at(-1)?.older != null;
	const [errorsBefore] = useState(query.errorUpdateCount);
	const [loading, setLoading] = useState(false);
	const list = useRef<HTMLOListElement>(null);
	/** How many lines there were when more were asked for. */
	const shown = useRef(0);
	/** The button had the focus when it went away. */
	const focusLost = useRef(false);
	const empty = useRef<HTMLParagraphElement>(null);
	/** Likewise, a line had it. */
	const lineLost = useRef(false);
	const client = useQueryClient();
	/** The comment that the User is asked about. */
	const [deleting, setDeleting] = useState<string | null>(null);
	/** Its ⋯ button, for when they have answered. */
	const askedFrom = useRef<HTMLButtonElement>(null);

	const focusList = useCallback(() => {
		(list.current ?? empty.current)?.focus({ preventScroll: true });
	}, []);
	const watchLine = useCallback((line: HTMLLIElement) => {
		return () => {
			if (line.contains(document.activeElement)) lineLost.current = true;
		};
	}, []);
	useLayoutEffect(() => {
		if (!lineLost.current) return;
		lineLost.current = false;
		focusList();
	});

	const watchFocus = useCallback((button: HTMLButtonElement) => {
		return () => {
			if (document.activeElement === button) focusLost.current = true;
		};
	}, []);
	// On to the first line it loaded, or the focus would be nowhere.
	useLayoutEffect(() => {
		if (!focusLost.current) return;
		focusLost.current = false;
		const line = list.current?.children[shown.current];
		if (line instanceof HTMLElement) line.focus();
	});

	async function load(run: () => Promise<unknown>) {
		if (loading) return;
		shown.current = lines?.length ?? 0;
		setLoading(true);
		try {
			await run();
		} finally {
			setLoading(false);
		}
	}

	/**
	 * One fetch at a time: loading older lines during a refresh would cancel
	 * it and lose the newest, and a refresh cancels loading older ones. That
	 * happens when the click itself saves the description it left.
	 */
	async function showOlder() {
		const pages = query.data?.pages.length ?? 0;
		if (isFetching) await refetch({ cancelRefetch: false });
		const result = await fetchNextPage();
		if (!result.isError && result.data?.pages.length === pages) {
			await fetchNextPage();
		}
	}

	// While trying again the query is no longer in error, but the button stays
	// until there are lines to take its place. Failures from before the Card
	// was opened again don't count.
	const failed = !lines && query.errorUpdateCount > errorsBefore;
	const failure = failed
		? `Couldn't load the ${name}.`
		: query.isFetchNextPageError && `Couldn't load older ${name}.`;

	return (
		<div aria-busy={isFetching && !lines} className="flex flex-col gap-3">
			{lines && lines.length > 0 && (
				<LineList
					lines={lines}
					ref={list}
					label={name}
					watchLine={watchLine}
					comment={(line) => (
						<Comment
							boardId={boardId}
							cardId={cardId}
							line={line}
							editing={edited.some(({ id }) => id === line.id)}
							onEdit={() => startEdit(client, cardId, line)}
							onDelete={(button) => {
								askedFrom.current = button;
								setDeleting(line.id);
							}}
						/>
					)}
				/>
			)}
			{lines?.length === 0 && (
				<p
					ref={empty}
					tabIndex={-1}
					className="rounded-md text-muted-foreground text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
				>
					No comments yet
				</p>
			)}
			{!lines && !failed && <Loading name={name} />}
			{(failed || hasOlder) && (
				<div className="flex flex-wrap items-center gap-x-3 gap-y-1">
					{failure && (
						<p role="alert" className="text-muted-foreground text-sm">
							{failure}
						</p>
					)}
					<Button
						ref={watchFocus}
						type="button"
						variant="outline"
						size="sm"
						// Not `disabled`, which would drop the focus.
						aria-disabled={loading}
						className="aria-disabled:opacity-50"
						onClick={() => load(lines ? showOlder : refetch)}
					>
						{failure ? "Try again" : "Show older"}
					</Button>
				</div>
			)}
			<ConfirmDelete
				open={deleting !== null}
				onOpenChange={(open) => open || setDeleting(null)}
				onCloseAutoFocus={(event) => {
					event.preventDefault();
					// Gone already if the server was quick.
					if (askedFrom.current?.isConnected) askedFrom.current.focus();
					else focusList();
				}}
				title="Delete this comment?"
				description="The comment is deleted for good. This can't be undone."
				onConfirm={() => {
					if (deleting)
						void deleteCommentOrSay(client, boardId, cardId, deleting);
				}}
			/>
		</div>
	);
}

const lineCount = ({ pages }: { pages: ReadonlyArray<ActivityPage> }) =>
	pages.reduce((count, { lines }) => count + lines.length, 0);

/**
 * The lines with every comment being edited among them, also one that isn't
 * loaded: older than what this tab has, pushed off the last page by a new
 * line, or deleted elsewhere. Its box would otherwise go, with the text in it.
 */
function withEdited(
	lines: ReadonlyArray<ActivityLine>,
	edited: ReadonlyArray<ActivityLine>,
): ReadonlyArray<ActivityLine> {
	const missing = edited.filter(({ id }) =>
		lines.every((line) => line.id !== id),
	);
	if (missing.length === 0) return lines;
	// By id, newest first; that the Card was created is always last.
	const place = ({ id, kind }: ActivityLine) =>
		kind === "created" ? 0 : Number(id);
	return [...lines, ...missing].sort((a, b) => place(b) - place(a));
}

function LineList({
	lines,
	label,
	ref,
	watchLine,
	comment,
}: {
	lines: ReadonlyArray<ActivityLine>;
	label: string;
	ref: Ref<HTMLOListElement>;
	/** Gets each line's element, and what it returns runs when that goes. */
	watchLine: (line: HTMLLIElement) => () => void;
	/** What a comment shows under its writer's name and the time. */
	comment: (line: ActivityLine) => ReactNode;
}) {
	const now = useNow();
	return (
		<ol
			ref={ref}
			aria-label={label}
			tabIndex={-1}
			className="flex w-full flex-col gap-3 rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
		>
			{lines.map((line) => (
				<li
					key={line.id}
					ref={watchLine}
					tabIndex={-1}
					className="flex gap-2 rounded-md text-muted-foreground text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
				>
					<Avatar size="sm" aria-hidden="true">
						<AvatarFallback>{initials(line.userName)}</AvatarFallback>
					</Avatar>
					{line.kind === "comment" ? (
						// relative: the ⋯ button is in its corner.
						<div className="relative min-w-0 flex-1">
							<p className="wrap-anywhere pr-8 leading-6">
								<Name>{line.userName}</Name> <Time at={line.at} now={now} />
								{line.edited && <span className="text-xs"> · edited</span>}
							</p>
							{comment(line)}
						</div>
					) : (
						// As tall as the avatar; long names wrap anywhere.
						<p className="wrap-anywhere min-w-0 flex-1 leading-6">
							<Name>{line.userName}</Name> {whatHappened(line)}{" "}
							<Time at={line.at} now={now} />
						</p>
					)}
				</li>
			))}
		</ol>
	);
}

/** A comment's text and ⋯ menu, or the box to change it in. */
function Comment({
	boardId,
	cardId,
	line,
	editing,
	onEdit,
	onDelete,
}: {
	boardId: string;
	cardId: string;
	line: ActivityLine;
	editing: boolean;
	onEdit: () => void;
	/** Gets the ⋯ button. */
	onDelete: (button: HTMLButtonElement | null) => void;
}) {
	const button = useRef<HTMLButtonElement>(null);
	/** Not for a box that comes back with its tab. */
	const [focusBox, setFocusBox] = useState(false);
	const wasEditing = useRef(editing);
	// Back to the button, if the focus was in the box that closed.
	useLayoutEffect(() => {
		const closed = wasEditing.current && !editing;
		wasEditing.current = editing;
		if (!closed) return;
		// Safari doesn't focus a button that is clicked, but the line around it.
		const focused = document.activeElement;
		if (
			focused === document.body ||
			focused === button.current?.closest("li")
		) {
			button.current?.focus();
		}
	}, [editing]);

	if (editing) {
		return (
			<div className="mt-1 text-foreground">
				<EditComment
					boardId={boardId}
					cardId={cardId}
					id={line.id}
					autoFocus={focusBox}
				/>
			</div>
		);
	}
	return (
		<>
			<DescriptionText
				markdown={line.to ?? ""}
				// The same size as in the box.
				className="text-base text-foreground md:text-sm"
			/>
			<div className="absolute top-0 right-0">
				<CommentMenu
					ref={button}
					onEdit={() => {
						setFocusBox(true);
						onEdit();
					}}
					onDelete={() => onDelete(button.current)}
				/>
			</div>
		</>
	);
}

/** How long ago, with the exact time on hover and for a screen reader. */
function Time({ at, now }: { at: Date; now: Date }) {
	return (
		<time
			dateTime={at.toISOString()}
			title={exactTime(at)}
			// relative: holds the sr-only text, which is placed absolutely and
			// could otherwise make the page longer.
			className="relative whitespace-nowrap text-muted-foreground text-xs"
		>
			{timeAgo(at, now)}
			<span className="sr-only">, {exactTime(at)}</span>
		</time>
	);
}

function whatHappened({ kind, from, to }: ActivityLine): ReactNode {
	switch (kind) {
		case "comment":
			// Shown as itself, not in words.
			return null;
		case "created":
			return "created the card";
		case "title":
			return (
				<>
					renamed the card from <Name>{from}</Name> to <Name>{to}</Name>
				</>
			);
		case "description":
			return "changed the description";
		case "column":
			return (
				<>
					moved the card from <Name>{from}</Name> to <Name>{to}</Name>
				</>
			);
		case "label-added":
			return (
				<>
					added the label <Name>{to}</Name>
				</>
			);
		case "label-removed":
			return (
				<>
					removed the label <Name>{from}</Name>
				</>
			);
		case "due-date":
			if (to === null) return "removed the due date";
			return (
				<>
					{from === null ? "set" : "changed"} the due date to{" "}
					<Name>{exactDay(fromDay(to))}</Name>
				</>
			);
	}
}

/** What a line is about, standing out from the words around it. */
function Name({ children }: { children: ReactNode }) {
	return <span className="font-medium text-foreground">{children}</span>;
}

/** The time, to the last half minute, kept up to date while the page is open. */
function useNow(): Date {
	const checks = useSyncExternalStore(
		onClockCheck,
		() => Math.floor(Date.now() / CHECK_EVERY_MS),
		// Never shown: the lines load only in the browser.
		() => 0,
	);
	return new Date(checks * CHECK_EVERY_MS);
}

function Loading({ name }: { name: string }) {
	return (
		<div className="flex w-full items-center gap-2">
			<span className="sr-only">Loading the {name}…</span>
			<Skeleton className="size-6 rounded-full" />
			<Skeleton className="h-4 w-48 max-w-full" />
		</div>
	);
}

/**
 * Up to two letters for the avatar, as in the User menu (auth/UserMenu.tsx,
 * which keeps its own to itself).
 */
function initials(name: string): string {
	const words = name.split(/[\s._-]+/).filter(Boolean);
	const first = words[0]?.[0] ?? "?";
	const last = words.length > 1 ? (words.at(-1)?.[0] ?? "") : "";
	return (first + last).toUpperCase();
}
