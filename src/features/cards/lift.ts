// The physics of a dragged Card: it leans the way the hand moves it and
// swings back upright when the hand stops, on a slightly bouncy spring.
// Pure numbers, so the feel is tested here and drawn in CardList.tsx.

/** How far a dragged Card leans at most, in degrees. */
export const MAX_TILT_DEG = 3;

/** Degrees of lean per pixel a millisecond of sideways speed. */
const TILT_PER_SPEED = 4;

/**
 * How far a Card moving sideways at `velocityX` (pixels a millisecond,
 * positive to the right) leans: clockwise to the right, as a held card
 * trails its top edge behind the hand, and never past MAX_TILT_DEG.
 */
export function tiltFor(velocityX: number): number {
	const tilt = velocityX * TILT_PER_SPEED;
	return Math.max(-MAX_TILT_DEG, Math.min(MAX_TILT_DEG, tilt)) || 0;
}

export interface SpringState {
	value: number;
	/** Units a second. */
	velocity: number;
}

/** Stiffness, per second squared, and damping ratio (under 1 bounces). */
const STIFFNESS = 380;
const DAMPING_RATIO = 0.72;
const DAMPING = 2 * Math.sqrt(STIFFNESS) * DAMPING_RATIO;

/** The longest step taken at once, so a dropped frame can't blow it up. */
const MAX_STEP_MS = 16;

/** Moves `state` `dtMs` milliseconds towards `target`. */
export function springStep(
	state: SpringState,
	target: number,
	dtMs: number,
): SpringState {
	let { value, velocity } = state;
	let left = Math.max(0, dtMs);
	while (left > 0) {
		const dt = Math.min(left, MAX_STEP_MS) / 1000;
		const force = -STIFFNESS * (value - target) - DAMPING * velocity;
		velocity += force * dt;
		value += velocity * dt;
		left -= MAX_STEP_MS;
	}
	return { value, velocity };
}

/** Whether `state` is at rest on `target`, near enough that no one sees a difference. */
export function settle(state: SpringState, target: number): boolean {
	return (
		Math.abs(state.value - target) < 0.01 && Math.abs(state.velocity) < 0.1
	);
}
