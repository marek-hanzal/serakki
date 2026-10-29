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
	expect(result.color).toBe(0xcacaca);
	expect(result.contributions).toHaveLength(12);
	expect(result.contributions[0]?.distance).toBe(5);
	expect(result.contributions[0]?.intensity).toBeCloseTo(0.05);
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
});
