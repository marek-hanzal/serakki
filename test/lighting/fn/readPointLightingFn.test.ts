import { expect, it } from "vitest";
import { readPointLightingFn } from "~/lighting/fn/readPointLightingFn";
import type { PointLight } from "~/lighting/type/PointLight";

// The old Atmosphere tests only cover the global clock curve. This protects the new
// direct-light contract against a render budget dropping real source contributions.
it("sums every circular source while an unlit surface stays black", () => {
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
		}).color,
	).toBe(0);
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
	expect(result.color).toBe(0x3b3b3b);
	expect(result.contributions).toHaveLength(12);
	expect(result.contributions[0]?.distance).toBe(5);
	expect(result.contributions[0]?.intensity).toBeCloseTo(0.003380408653846154);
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
	expect(diagonal.color).toBe(0);
	expect(diagonal.contributions).toEqual([]);
	const warm = readPointLightingFn({
		x: 0,
		y: 0,
		ambient,
		maxBrightness: 1,
		sources: [
			{
				...sources[0]!,
				x: 0,
				y: 0,
				color: 0xff8040,
				intensity: 0.01,
			},
		],
	});
	// Author colors must survive decode/encode rather than shifting warm light toward white.
	expect(warm.color).toBe(0x1f1008);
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
	expect(night.saturation).toBeCloseTo(8 / 8.01);
	expect(day.saturation).toBeCloseTo(0.8 / 8.8);
	expect(day.radiance).toEqual(night.radiance);
});
