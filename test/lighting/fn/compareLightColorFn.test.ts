import { expect, it } from "vitest";
import { compareLightColorFn } from "~/lighting/fn/compareLightColorFn";
import { readLightRadianceFn } from "~/lighting/fn/readLightRadianceFn";

// Gameplay color gates must preserve HDR proportions and the exact radius, independently of source strength.
it("compares decoded color composition without clipping HDR energy or inventing light at zero", () => {
	const compareFn = (
		red: number,
		green: number,
		blue: number,
		tolerance = 0.02,
		color = "#0000FF",
	) =>
		compareLightColorFn({
			total: {
				red,
				green,
				blue,
			},
			tolerance,
			color,
		});
	const near = readLightRadianceFn({
		color: 0x141edc,
		intensity: 7,
	});
	const result = compareLightColorFn({
		total: near,
		color: "#0000FF",
		tolerance: 0.02,
	});
	expect(result.distance).toBeCloseTo(Math.hypot((20 / 220) ** 2.2, (30 / 220) ** 2.2), 14);
	expect(result.accepted).toBe(true);
	expect(compareFn(1, 0, 0).accepted).toBe(false);
	expect(compareFn(0, 0, 0.000001, 0).accepted).toBe(true);
	expect(compareFn(0, 0, 64, 0).accepted).toBe(true);
	expect(compareFn(0, 0, 0, 0).accepted).toBe(false);
	expect(compareFn(0, 0, 0, 0, "#000000").accepted).toBe(true);
	expect(compareFn(0, 0, 0, 1).accepted).toBe(true);
	expect(compareFn(2, 2, 2, 0, "#808080").accepted).toBe(true);
	expect(compareFn(2, 2, 2, 0, "#FFFFFF").accepted).toBe(true);
	expect(compareFn(0, 0, 0, Math.sqrt(3), "#FFFFFF").accepted).toBe(true);
	// Clipping to (1,0,1) would reject this correctly blue-dominated HDR light.
	expect(compareFn(2, 0, 20, 0.1)).toEqual({
		distance: 0.1,
		accepted: true,
	});
	expect(compareFn(2, 0, 20, 0.1 - Number.EPSILON).accepted).toBe(false);
	expect(
		compareLightColorFn({
			total: near,
			color: "#0000FF",
			tolerance: result.distance,
		}).accepted,
	).toBe(true);
	expect(
		compareLightColorFn({
			total: near,
			color: "#0000FF",
			tolerance: result.distance - Number.EPSILON,
		}).accepted,
	).toBe(false);
});
