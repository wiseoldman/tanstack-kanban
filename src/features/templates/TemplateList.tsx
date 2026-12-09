import { Link } from "@tanstack/react-router";

import { BUILTIN_TEMPLATES, describeContents, describeCounts } from "./builtin";
import { NewTemplateDialog } from "./UseTemplateDialog";

const ITEM_CLASSES =
	"block rounded-lg border px-4 py-3 hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring";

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
		<div className="mx-auto w-full max-w-3xl px-4 py-8 md:py-16">
			<div className="flex items-center justify-between gap-4">
				<h1 className="font-bold text-3xl tracking-tight md:text-4xl">
					Templates
				</h1>
				<NewTemplateDialog onCreate={onCreate} />
			</div>
			<h2 className="mt-6 font-semibold text-muted-foreground text-sm">
				Built in
			</h2>
			<ul aria-label="Built-in templates" className="mt-2 space-y-2">
				{BUILTIN_TEMPLATES.map((template) => (
					<li key={template.id}>
						<Link
							to="/templates/builtin/$templateId"
							params={{ templateId: template.id }}
							className={ITEM_CLASSES}
						>
							<span className="block font-medium">{template.name}</span>
							<span className="block text-muted-foreground text-sm">
								{describeContents(template.contents)}
							</span>
						</Link>
					</li>
				))}
			</ul>
			<h2 className="mt-6 font-semibold text-muted-foreground text-sm">
				Your templates
			</h2>
			{own.length === 0 ? (
				<p className="mt-2 text-muted-foreground text-sm">
					None yet. Make one with New, or with Make template on a board.
				</p>
			) : (
				<ul aria-label="Your templates" className="mt-2 space-y-2">
					{own.map((template) => (
						<li key={template.id}>
							<Link
								to="/templates/$templateId"
								params={{ templateId: template.id }}
								className={ITEM_CLASSES}
							>
								<span className="block break-words font-medium">
									{template.name}
								</span>
								<span className="block text-muted-foreground text-sm">
									{describeCounts(template.columnCount, template.labelCount)}
								</span>
							</Link>
						</li>
					))}
				</ul>
			)}
		</div>
	);
}
