/** A Template id that isn't one. */
export function TemplateNotFound() {
	return (
		<div className="mx-auto w-full max-w-3xl px-4 py-8 md:py-16">
			<h1 className="font-bold text-3xl tracking-tight md:text-4xl">
				Template not found
			</h1>
			<p className="mt-4 text-muted-foreground">There's no such template.</p>
		</div>
	);
}
