import { describe, expect, it } from "vitest";

import { MAX_TILT_DEG, settle, springStep, tiltFor } from "./lift";

describe("tiltFor", () => {
	it("leans a Card the way it moves, clockwise to the right", () => {
		expect(tiltFor(0.5)).toBeGreaterThan(0);
		expect(tiltFor(-0.5)).toBeLessThan(0);
	});

	it("keeps a Card at rest upright", () => {
		expect(tiltFor(0)).toBe(0);
	});

	it("never leans past the maximum, however fast the hand", () => {
		expect(tiltFor(50)).toBe(MAX_TILT_DEG);
		expect(tiltFor(-50)).toBe(-MAX_TILT_DEG);
	});
});

describe("springStep", () => {
	/** Runs the spring at 60 frames a second for `ms`, noting its peak. */
	function run(target: number, ms: number) {
		let state = { value: 0, velocity: 0 };
		let peak = 0;
		for (let t = 0; t < ms; t += 16) {
			state = springStep(state, target, 16);
			peak = Math.max(peak, state.value);
		}
		return { state, peak };
	}

	it("comes to rest on its target within half a second", () => {
		const { state } = run(3, 500);
		expect(state.value).toBeCloseTo(3, 1);
		expect(settle(state, 3)).toBe(true);
	});

	it("overshoots a little, as a hand-held thing does, but not much", () => {
		const { peak } = run(3, 500);
		expect(peak).toBeGreaterThan(3);
		expect(peak).toBeLessThan(3 * 1.2);
	});

	it("stays stable through a long, janky frame", () => {
		let state = { value: 0, velocity: 0 };
		state = springStep(state, 3, 500);
		expect(Math.abs(state.value)).toBeLessThan(6);
	});
});
