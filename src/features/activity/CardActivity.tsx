import { useInfiniteQuery } from "@tanstack/react-query";
import {
	type ReactNode,
	type Ref,
	useCallback,
	useDeferredValue,
	useLayoutEffect,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";

import { Avatar, AvatarFallback } from "#/components/ui/avatar";
import { Button } from "#/components/ui/button";
import { Skeleton } from "#/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "#/components/ui/tabs";
import { CHECK_EVERY_MS, onClockCheck } from "#/features/cards/clock-check";
import { DescriptionText } from "#/features/cards/DescriptionText";
import { fromDay } from "#/features/cards/due-date";
import { CommentBox } from "#/features/comments/CommentBox";

import { activityQuery } from "./activity.query";
import {
	ACTIVITY_SHOWS,
	type ActivityLine,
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
 * three tabs: both, or either alone. A box to write a comment is above the
 * lists with comments. Each list loads by itself, only in the browser, so the
 * Card never waits for it, and a failure stays in this part, with Try again.
 */
export function CardActivity({
	boardId,
	cardId,
}: {
	boardId: string;
	cardId: string;
}) {
	const [show, setShow] = useState<ActivityShow>("all");
	// The old list stays until the new one is ready, instead of the page waiting
	// for it (see `Lines`).
	const listed = useDeferredValue(show);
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
	const data = useDeferredValue(query.data, null);
	const lines = data?.pages.flatMap((page) => page.lines);
	const hasOlder = data?.pages.at(-1)?.older != null;
	const [errorsBefore] = useState(query.errorUpdateCount);
	const [loading, setLoading] = useState(false);
	const list = useRef<HTMLOListElement>(null);
	/** How many lines there were when more were asked for. */
	const shown = useRef(0);
	/** The button had the focus when it went away. */
	const focusLost = useRef(false);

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
				<LineList lines={lines} ref={list} label={name} />
			)}
			{lines?.length === 0 && (
				<p className="text-muted-foreground text-sm">No comments yet</p>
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
		</div>
	);
}

function LineList({
	lines,
	label,
	ref,
}: {
	lines: ReadonlyArray<ActivityLine>;
	label: string;
	ref: Ref<HTMLOListElement>;
}) {
	const now = useNow();
	return (
		<ol ref={ref} aria-label={label} className="flex w-full flex-col gap-3">
			{lines.map((line) => (
				<li
					key={line.id}
					tabIndex={-1}
					className="flex gap-2 rounded-md text-muted-foreground text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
				>
					<Avatar size="sm" aria-hidden="true">
						<AvatarFallback>{initials(line.userName)}</AvatarFallback>
					</Avatar>
					{line.kind === "comment" ? (
						<div className="min-w-0 flex-1">
							<p className="wrap-anywhere leading-6">
								<Name>{line.userName}</Name> <Time at={line.at} now={now} />
							</p>
							<DescriptionText
								markdown={line.to ?? ""}
								// The same size as in the box.
								className="text-base text-foreground md:text-sm"
							/>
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
