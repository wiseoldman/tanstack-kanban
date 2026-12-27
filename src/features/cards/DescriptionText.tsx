import { cn } from "cn";
import { lazy, memo, Suspense } from "react";

export interface DescriptionTextProps {
	markdown: string;
	className?: string;
}

const FormattedText = lazy(() =>
	import("./FormattedText").catch(() => ({ default: PlainText })),
);

/**
 * Markdown to read, not to edit: it looks as it does in `DescriptionBox`, by
 * the same rules, but without an editor, so there can be many on a page. The
 * formats load with the first one; until then, or if they can't, the Markdown
 * itself is there to read.
 */
export const DescriptionText = memo(function DescriptionText({
	markdown,
	className,
}: DescriptionTextProps) {
	const box = cn("card-description", className);
	return (
		<Suspense
			fallback={<PlainText markdown={markdown} className={box} loading />}
		>
			<FormattedText markdown={markdown} className={box} />
		</Suspense>
	);
});

function PlainText({
	markdown,
	className,
	loading,
}: DescriptionTextProps & { loading?: boolean }) {
	return (
		<div aria-busy={loading} className={className}>
			<p>{markdown}</p>
		</div>
	);
}
