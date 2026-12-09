/** A page that exists so its link works, before its feature is built. */
export function ComingSoon({ title }: { title: string }) {
	return (
		<div className="mx-auto w-full max-w-3xl px-4 py-8 md:py-16">
			<h1 className="font-bold text-3xl tracking-tight md:text-4xl">{title}</h1>
			<p className="mt-4 text-muted-foreground">Coming soon.</p>
		</div>
	);
}
