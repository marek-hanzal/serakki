import { expect, it } from "vitest";
import { readPointLightingFn } from "~/lighting/fn/readPointLightingFn";
import type { PointLight } from "~/lighting/type/PointLight";

// Canonical direct-light queries retain every source independently of render budgets.
it("sums every circular source and retains canonical radiance across display grading", () => {
	const ambient = {
		color: 0xffffff,
		intensity: 0,
	};
	expect(
		readPointLightingFn({
			x: 0,
			y: 0,
			ambient,
			maxBrightness: 1,
			sources: [],
		}).radiance,
	).toEqual({
		red: 0,
		green: 0,
		blue: 0,
	});
	const sources: PointLight[] = Array.from(
		{
			length: 12,
		},
		(_, index) => ({
			id: `source-${index}`,
			ownerId: `item-${index}`,
			x: 3,
			y: 4,
			radius: 10,
			saturation: 1,
			color: 0xffffff,
			intensity: 0.1,
		}),
	);
	const result = readPointLightingFn({
		x: 0,
		y: 0,
		ambient,
		maxBrightness: 1,
		sources,
	});
	expect(result.contributions).toHaveLength(12);
	expect(result.contributions[0]?.distance).toBe(5);
	expect(result.contributions[0]?.intensity).toBeCloseTo(0.003380408653846154);
	const totalRadiance = 12 * 0.003380408653846154;
	expect(result.radiance).toEqual({
		red: expect.closeTo(totalRadiance),
		green: expect.closeTo(totalRadiance),
		blue: expect.closeTo(totalRadiance),
	});
	const diagonal = readPointLightingFn({
		x: 4,
		y: 4,
		ambient,
		maxBrightness: 1,
		sources: [
			{
				...sources[0]!,
				x: 0,
				y: 0,
				radius: 5,
			},
		],
	});
	expect(diagonal.contributions).toEqual([]);
	const source = {
		...sources[0]!,
		x: 0,
		y: 0,
		intensity: 8,
	};
	const night = readPointLightingFn({
		x: 0,
		y: 0,
		ambient: {
			color: 0xffffff,
			intensity: 0.01,
		},
		maxBrightness: 0.9,
		saturation: 0,
		sources: [
			source,
		],
	});
	const day = readPointLightingFn({
		x: 0,
		y: 0,
		ambient: {
			color: 0xffffff,
			intensity: 0.8,
		},
		maxBrightness: 0.9,
		saturation: 1,
		sources: [
			{
				...source,
				saturation: 0,
			},
		],
	});
	expect(day.radiance).toEqual(night.radiance);
});
