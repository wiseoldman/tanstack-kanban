import { Link } from "@tanstack/react-router";

import {
	LIST_CLASSES,
	ListPage,
	ListSection,
	ROW_LINK_CLASSES,
} from "#/components/ListPage";

import { BUILTIN_TEMPLATES, describeContents, describeCounts } from "./builtin";
import { NewTemplateDialog } from "./UseTemplateDialog";

/**
 * `/templates`: the built-in Templates, each linking to its read-only
 * preview, then the User's own (`own`, newest first), each linking to its
 * page, where it is edited. New (`onCreate`) makes an empty one.
 */
export function TemplateList({
	own,
	onCreate,
}: {
	own: ReadonlyArray<{
		id: string;
		name: string;
		columnCount: number;
		labelCount: number;
	}>;
	onCreate: (name: string) => Promise<void>;
}) {
	return (
		<ListPage
			title="Templates"
			action={<NewTemplateDialog onCreate={onCreate} />}
		>
			<ListSection title="Built in">
				<ul aria-label="Built-in templates" className={LIST_CLASSES}>
					{BUILTIN_TEMPLATES.map((template) => (
						<li key={template.id}>
							<Link
								to="/templates/builtin/$templateId"
								params={{ templateId: template.id }}
								className={ROW_LINK_CLASSES}
							>
								<Row
									name={template.name}
									detail={describeContents(template.contents)}
								/>
							</Link>
						</li>
					))}
				</ul>
			</ListSection>
			<ListSection title="Your templates">
				{own.length === 0 ? (
					// Dashed and row-high: where your Templates will go.
					<p className="rounded-lg border border-dashed px-4 py-3 text-muted-foreground text-sm">
						None yet. Make one with New, or with Make template on a board.
					</p>
				) : (
					<ul aria-label="Your templates" className={LIST_CLASSES}>
						{own.map((template) => (
							<li key={template.id}>
								<Link
									to="/templates/$templateId"
									params={{ templateId: template.id }}
									className={ROW_LINK_CLASSES}
								>
									<Row
										name={template.name}
										detail={describeCounts(
											template.columnCount,
											template.labelCount,
										)}
									/>
								</Link>
							</li>
						))}
					</ul>
				)}
			</ListSection>
		</ListPage>
	);
}

/** A Template's name over what it holds. */
function Row({ name, detail }: { name: string; detail: string }) {
	return (
		<span className="min-w-0">
			<span className="block break-words font-medium">{name}</span>
			<span className="block text-muted-foreground text-sm">{detail}</span>
		</span>
	);
}
