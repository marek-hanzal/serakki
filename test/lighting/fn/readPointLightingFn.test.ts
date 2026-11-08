import { expect, it } from "vitest";
import { readPointLightingFn } from "~/lighting/fn/readPointLightingFn";
import type { PointLight } from "~/lighting/type/PointLight";

// Direct-light samples retain every source independently of render budgets.
it("retains every circular source and weights saturation by ambient and local energy", () => {
	const ambient = {
		color: 0xffffff,
		intensity: 0,
	};
	expect(
		readPointLightingFn({
			x: 0,
			y: 0,
			ambient,
			sources: [],
		}),
	).toEqual({
		saturation: 1,
		contributions: [],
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
		sources,
	});
	expect(result.contributions).toHaveLength(12);
	expect(result.contributions).toEqual(
		sources.map((source) => ({
			source,
			intensity: expect.closeTo(0.003380408653846154, 12),
		})),
	);
	expect(result.saturation).toBe(1);
	const diagonal = readPointLightingFn({
		x: 4,
		y: 4,
		ambient,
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
		saturation: 1,
		sources: [
			{
				...source,
				saturation: 0,
			},
		],
	});
	expect(night.saturation).toBeCloseTo(8 / 8.01, 12);
	expect(day.saturation).toBeCloseTo(0.8 / 8.8, 12);
});
