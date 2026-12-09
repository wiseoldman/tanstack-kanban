/** What `/` shows in place of the list when the User has no Boards yet. */
export function NoBoards() {
	return (
		<div className="mt-6 text-muted-foreground">
			<p>No boards yet.</p>
			<p className="mt-1">Create your first one with New.</p>
		</div>
	);
}
