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
			ownerId: `item-${index}`,
			x: 3,
			y: 4,
			falloff: "physical" as const,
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
				falloff: "physical" as const,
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

// Authored presets control observable illumination, including the deliberately dark ring centre.
it("samples distinct bounded profiles at the source, mid-radius and boundary", () => {
	const sampleFn = (falloff: PointLight["falloff"], distance: number) =>
		readPointLightingFn({
			x: distance,
			y: 0,
			ambient: {
				color: 0xffffff,
				intensity: 0,
			},
			sources: [
				{
					ownerId: "lamp",
					x: 0,
					y: 0,
					radius: 4,
					falloff,
					saturation: 1,
					color: 0xffffff,
					intensity: 1,
				},
			],
		}).contributions[0]?.intensity ?? 0;
	for (const profile of [
		"physical",
		"linear",
		"soft",
		"ring",
	] as const) {
		expect(sampleFn(profile, 4)).toBe(0);
		expect(sampleFn(profile, 5)).toBe(0);
	}
	expect(sampleFn("physical", 0)).toBe(1);
	expect(sampleFn("physical", 2)).toBeCloseTo(0.17578125, 12);
	expect(sampleFn("linear", 1)).toBeCloseTo(0.75, 12);
	expect(sampleFn("soft", 1)).toBeCloseTo(0.84375, 12);
	expect(sampleFn("ring", 0)).toBe(0);
	expect(sampleFn("ring", 2)).toBe(1);
	expect(sampleFn("ring", 3)).toBeCloseTo(0.5625, 12);
});
