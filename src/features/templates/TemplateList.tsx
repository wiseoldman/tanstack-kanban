import { Link } from "@tanstack/react-router";

import { BUILTIN_TEMPLATES, describeContents } from "./builtin";

/**
 * `/templates`: the built-in Templates, each linking to its read-only
 * preview, where it can be used.
 */
export function TemplateList() {
	return (
		<div className="mx-auto w-full max-w-3xl px-4 py-8 md:py-16">
			<h1 className="font-bold text-3xl tracking-tight md:text-4xl">
				Templates
			</h1>
			<h2 className="mt-6 font-semibold text-muted-foreground text-sm">
				Built in
			</h2>
			<ul aria-label="Built-in templates" className="mt-2 space-y-2">
				{BUILTIN_TEMPLATES.map((template) => (
					<li key={template.id}>
						<Link
							to="/templates/builtin/$templateId"
							params={{ templateId: template.id }}
							className="block rounded-lg border px-4 py-3 hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
						>
							<span className="block font-medium">{template.name}</span>
							<span className="block text-muted-foreground text-sm">
								{describeContents(template.contents)}
							</span>
						</Link>
					</li>
				))}
			</ul>
		</div>
	);
}
