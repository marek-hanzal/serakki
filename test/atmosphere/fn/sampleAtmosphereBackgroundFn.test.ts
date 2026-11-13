import { expect, it } from "vitest";
import { sampleAtmosphereBackgroundFn } from "~/atmosphere/fn/sampleAtmosphereBackgroundFn";
import { DefaultAtmosphereLighting } from "~/atmosphere/constant/DefaultAtmosphereLighting";
import type { AtmosphereBackgroundSchema } from "~/atmosphere/schema/AtmosphereBackgroundSchema";

it("keeps whole appearances and black endpoints weighted through a fixed transition", () => {
	const stars: AtmosphereBackgroundSchema.Type = {
		visible: true,
		mode: "repeat",
		bloom: 1,
		materialUid: "stars",
		scale: 2,
		illumination: {
			color: "#FFFFFF",
			intensity: 0,
		},
		maxBrightness: 1,
		saturation: 1,
	};
	const phase = DefaultAtmosphereLighting.phases[4]!;
	const night = {
		shadowCapacity: 1,
		phases: [
			{
				...phase,
				frame: {
					...phase.frame,
					background: stars,
				},
			},
		],
	};
	const samples = sampleAtmosphereBackgroundFn(
		{
			lighting: undefined,
			transition: {
				progress: 0.5,
				from: night,
			},
		},
		720,
	);
	expect(samples.reduce((sum, sample) => sum + sample.weight, 0)).toBeCloseTo(1);
	expect(
		samples
			.filter(({ background }) => background === stars)
			.reduce((sum, { weight }) => sum + weight, 0),
	).toBeCloseTo(0.5);
	expect(samples.find(({ background }) => background === undefined)?.weight).toBeCloseTo(0.5);
	expect(
		sampleAtmosphereBackgroundFn(
			{
				lighting: night,
			},
			720,
		),
	).toEqual([
		{
			background: stars,
			weight: 1,
		},
	]);
});
