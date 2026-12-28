import { cn } from "cn";
import { memo, useState } from "react";

import { Skeleton } from "#/components/ui/skeleton";

import { loadOnce, useHydrated, useLoaded } from "./load-once";

export interface DescriptionTextProps {
	markdown: string;
	className?: string;
}

const formats = loadOnce<DescriptionTextProps>(() => import("./FormattedText"));

/**
 * Loads the formats ahead of the first text that needs them. The server
 * does so before it renders a page with a `DescriptionText`, or the page would
 * have the placeholder in it.
 */
export const loadFormats = formats.load;

/**
 * Markdown to read, not to edit: it looks as it does in `DescriptionBox`, by
 * the same rules, but without an editor, so there can be many on a page. The
 * formats load with the first one, unless `loadFormats` came before. Until
 * then a placeholder shows, never the Markdown, which is only there to read if
 * the formats can't load. What the server formatted stays on screen meanwhile.
 */
export const DescriptionText = memo(function DescriptionText({
	markdown,
	className,
}: DescriptionTextProps) {
	const box = cn("card-description", className);
	const loaded = useLoaded(formats);
	const hydrated = useHydrated();
	/** The text that the server has put on the page, formatted. */
	const [sent, setSent] = useState(hydrated ? undefined : markdown);
	// Gone from the page with the first other text, also if that changes back.
	if (sent !== undefined && sent !== markdown) setSent(undefined);

	if (loaded && loaded !== "failed") {
		const Formatted = loaded;
		return <Formatted markdown={markdown} className={box} />;
	}
	if (sent === markdown && typeof window !== "undefined") {
		return <AsSent className={box} />;
	}
	if (loaded === "failed")
		return <PlainText markdown={markdown} className={box} />;
	return <Placeholder markdown={markdown} className={box} />;
});

/**
 * Leaves in the page what the server put there. React doesn't compare an
 * element with `dangerouslySetInnerHTML` to the server's, and never sets it
 * here: it stays the same. A `Suspense` that waits for the formats would do
 * that too, but it shows its fallback as soon as any context above it changes,
 * as on a phone, where the sidebar finds out that it is on one.
 */
function AsSent({ className }: { className: string }) {
	return (
		<div
			className={className}
			suppressHydrationWarning
			// biome-ignore lint/security/noDangerouslySetInnerHtml: no HTML is set, see above.
			dangerouslySetInnerHTML={NOTHING}
		/>
	);
}

const NOTHING = { __html: "" };

/** Grey lines, about as many as the text has, up to a few. */
function Placeholder({ markdown, className }: DescriptionTextProps) {
	const count = markdown.split("\n").filter((line) => line.trim()).length;
	return (
		<div aria-busy="true" className={className}>
			<span className="sr-only">Loading the text…</span>
			{["w-3/4", "w-full", "w-1/2"].slice(0, count).map((width) => (
				<Skeleton key={width} className={cn("h-4 max-w-md", width)} />
			))}
		</div>
	);
}

/** When the formats can't be loaded, like offline. */
function PlainText({ markdown, className }: DescriptionTextProps) {
	return (
		<div className={className}>
			<p>{markdown}</p>
		</div>
	);
}
