import { useInfiniteQuery } from "@tanstack/react-query";
import {
	type ReactNode,
	type Ref,
	useCallback,
	useId,
	useLayoutEffect,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";

import { Avatar, AvatarFallback } from "#/components/ui/avatar";
import { Button } from "#/components/ui/button";
import { Skeleton } from "#/components/ui/skeleton";
import { CHECK_EVERY_MS, onClockCheck } from "#/features/cards/clock-check";
import { fromDay } from "#/features/cards/due-date";

import { activityQuery } from "./activity.query";
import type { ActivityLine } from "./activity-line";
import { exactDay, exactTime, timeAgo } from "./time-ago";

/**
 * What happened to a Card on a Board, newest first, under an Activity
 * heading. It loads by itself, only in the browser, so the Card never waits
 * for it, and a failure stays in this part, with Try again.
 */
export function CardActivity({
	boardId,
	cardId,
}: {
	boardId: string;
	cardId: string;
}) {
	const headingId = useId();
	const query = useInfiniteQuery(activityQuery(boardId, cardId));
	const { data, isFetching, refetch, fetchNextPage } = query;
	const lines = data?.pages.flatMap((page) => page.lines);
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
		const pages = data?.pages.length ?? 0;
		if (isFetching) await refetch({ cancelRefetch: false });
		const result = await fetchNextPage();
		if (!result.isError && result.data?.pages.length === pages) {
			await fetchNextPage();
		}
	}

	// While trying again the query is no longer in error, but the button stays.
	const failed = !lines && (query.isError || loading);
	const failure = failed
		? "Couldn't load the activity."
		: query.isFetchNextPageError && "Couldn't load older activity.";

	return (
		<section
			aria-labelledby={headingId}
			aria-busy={isFetching && !lines}
			className="flex flex-col gap-3"
		>
			<h2 id={headingId} className="font-medium text-sm">
				Activity
			</h2>
			{lines ? (
				<ActivityList lines={lines} ref={list} labelledBy={headingId} />
			) : (
				!failed && <Loading />
			)}
			{(failed || query.hasNextPage) && (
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
		</section>
	);
}

function ActivityList({
	lines,
	labelledBy,
	ref,
}: {
	lines: ReadonlyArray<ActivityLine>;
	labelledBy: string;
	ref: Ref<HTMLOListElement>;
}) {
	const now = useNow();
	return (
		<ol
			ref={ref}
			aria-labelledby={labelledBy}
			className="flex w-full flex-col gap-3"
		>
			{lines.map((line) => (
				<li
					key={line.id}
					tabIndex={-1}
					className="flex gap-2 rounded-md text-muted-foreground text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
				>
					<Avatar size="sm" aria-hidden="true">
						<AvatarFallback>{initials(line.userName)}</AvatarFallback>
					</Avatar>
					{/* As tall as the avatar; long names wrap anywhere. */}
					<p className="min-w-0 flex-1 wrap-anywhere leading-6">
						<Name>{line.userName}</Name> {whatHappened(line)}{" "}
						<time
							dateTime={line.at.toISOString()}
							title={exactTime(line.at)}
							// relative: holds the sr-only text, which is placed absolutely
							// and could otherwise make the page longer.
							className="relative whitespace-nowrap text-xs"
						>
							{timeAgo(line.at, now)}
							<span className="sr-only">, {exactTime(line.at)}</span>
						</time>
					</p>
				</li>
			))}
		</ol>
	);
}

function whatHappened({ kind, from, to }: ActivityLine): ReactNode {
	switch (kind) {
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

function Loading() {
	return (
		<div className="flex w-full items-center gap-2">
			<span className="sr-only">Loading the activity…</span>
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
