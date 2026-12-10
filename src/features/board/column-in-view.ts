/**
 * Which Column is in view on a phone, where the Columns snap into place as
 * the User swipes: the one whose snap point is nearest the list's scroll
 * position, or the last once the list is scrolled to its end (the last
 * Column can't scroll as far as its snap point). -1 when there are none.
 *
 * `snapPoints` holds each Column's snap point, as the `scrollLeft` that puts it
 * in place; `maxScrollLeft` is how far the list scrolls at most.
 */
export function columnInView({
	snapPoints,
	scrollLeft,
	maxScrollLeft,
}: {
	snapPoints: ReadonlyArray<number>;
	scrollLeft: number;
	maxScrollLeft: number;
}): number {
	if (snapPoints.length === 0) return -1;
	// Browsers can stop a fraction of a pixel short of the end.
	if (maxScrollLeft > 0 && scrollLeft >= maxScrollLeft - 1) {
		return snapPoints.length - 1;
	}
	let nearest = 0;
	snapPoints.forEach((point, index) => {
		if (
			Math.abs(point - scrollLeft) < Math.abs(snapPoints[nearest] - scrollLeft)
		) {
			nearest = index;
		}
	});
	return nearest;
}
