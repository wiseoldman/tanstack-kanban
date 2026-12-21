import type { ReactNode } from "react";

import {
	LabelChip,
	LabelChips,
	type LabelView,
} from "#/features/labels/LabelChip";

import {
	COLUMN_CARDS_CLASSES,
	COLUMN_CLASSES,
	COLUMNS_CLASSES,
	FILLS_SCREEN,
} from "./column-classes";

/** A Column as the preview shows it, with its Cards in order. */
export interface PreviewColumn {
	name: string;
	cards: ReadonlyArray<{ title: string; labelIds?: ReadonlyArray<string> }>;
}

/**
 * The board view, read-only, for a Template that can't be edited: its name,
 * `actions` (such as Use template) in the header, its Labels, then its
 * Columns side by side with their Cards. Nothing renames, drags, adds,
 * deletes or opens. Like the board view, it fills the screen, and a Column
 * too long for it scrolls its Cards.
 */
export function BoardPreview({
	name,
	columns,
	labels,
	actions,
}: {
	name: string;
	columns: ReadonlyArray<PreviewColumn>;
	labels: ReadonlyArray<LabelView>;
	actions?: ReactNode;
}) {
	return (
		<div {...FILLS_SCREEN} className="flex min-h-0 w-full flex-1 flex-col">
			<header className="flex flex-col gap-3 px-4 py-6 md:px-8 md:py-8">
				<div className="flex items-center gap-4">
					<h1 className="min-w-0 flex-1 truncate font-bold text-2xl tracking-tight md:text-3xl">
						{name}
					</h1>
					<div className="flex shrink-0 items-center gap-2">{actions}</div>
				</div>
				{labels.length > 0 && (
					<ul aria-label="Labels" className="flex flex-wrap gap-1">
						{labels.map((label) => (
							<li key={label.id}>
								<LabelChip label={label} />
							</li>
						))}
					</ul>
				)}
			</header>
			<ol aria-label="Columns" className={COLUMNS_CLASSES}>
				{columns.map((column, index) => (
					<li
						// Template Columns have no ids, and the preview never reorders.
						// biome-ignore lint/suspicious/noArrayIndexKey: see above
						key={index}
						aria-label={column.name}
						className={COLUMN_CLASSES}
					>
						<h2 className="p-2 px-3 font-semibold text-sm">{column.name}</h2>
						<div data-slot="column-cards" className={COLUMN_CARDS_CLASSES}>
							<ol
								aria-label={`Cards in ${column.name}`}
								className="flex flex-col gap-2 px-2 pb-2"
							>
								{column.cards.map((card, cardIndex) => (
									<li
										// biome-ignore lint/suspicious/noArrayIndexKey: as above
										key={cardIndex}
										className="list-none break-words rounded-md border bg-card px-3 py-2 text-sm shadow-xs"
									>
										{card.title}
										<LabelChips
											labels={labels}
											ids={card.labelIds ?? []}
											className="mt-1.5"
										/>
									</li>
								))}
							</ol>
						</div>
					</li>
				))}
			</ol>
		</div>
	);
}
