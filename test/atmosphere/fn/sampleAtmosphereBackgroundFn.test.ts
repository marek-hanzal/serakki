import { expect, it } from "vitest";
import { sampleAtmosphereBackgroundFn } from "~/atmosphere/fn/sampleAtmosphereBackgroundFn";
import { DefaultAtmosphereLighting } from "~/atmosphere/constant/DefaultAtmosphereLighting";
import type { AtmosphereBackgroundSchema } from "~/atmosphere/schema/AtmosphereBackgroundSchema";
import { readBackgroundCameraFn } from "~/game-scene/fn/readBackgroundCameraFn";

it("keeps whole appearances and black endpoints weighted through a captured front and a later retarget", () => {
	const stars: AtmosphereBackgroundSchema.Type = {
		visible: true,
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
	const clouds = {
		...stars,
		materialUid: "clouds",
		color: "#AABBFF",
		scale: 4,
	};
	const point = DefaultAtmosphereLighting.frames[4]!;
	const night = {
		shadowCapacity: 1,
		frames: [
			{
				...point,
				frame: {
					...point.frame,
					background: stars,
				},
			},
		],
	};
	const day = {
		shadowCapacity: 1,
		frames: [
			{
				...point,
				frame: {
					...point.frame,
					background: clouds,
				},
			},
		],
	};
	const samples = sampleAtmosphereBackgroundFn(
		{
			lighting: undefined,
			transition: {
				progress: 0.5,
				sweep: {
					angle: null,
					irregularity: 0,
					softness: 0.2,
				},
				blend: {
					source: {
						atmospheres: [],
					},
					atmospheres: [
						{
							lighting: night,
							weight: 0.5,
						},
					],
					front: {
						from: night,
						to: day,
						progress: 0.5,
						sweep: {
							angle: null,
							irregularity: 0,
							softness: 0.2,
						},
						weight: 0.5,
					},
				},
			},
		},
		720,
	);
	expect(samples.reduce((sum, sample) => sum + sample.weight, 0)).toBeCloseTo(1);
	expect(
		samples
			.filter(({ background }) => background === stars)
			.reduce((sum, { weight }) => sum + weight, 0),
	).toBeCloseTo(0.375);
	expect(samples.find(({ background }) => background === clouds)?.weight).toBeCloseTo(0.125);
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

it("keeps quarter-depth pan slower at minimum zoom and preserves the viewed center on resize", () => {
	for (const zoom of [
		0.08,
		1.65,
	]) {
		const first = readBackgroundCameraFn({
			x: -100,
			y: 40,
			zoom,
			width: 800,
			height: 600,
		});
		const pan = readBackgroundCameraFn({
			x: 100,
			y: -60,
			zoom,
			width: 800,
			height: 600,
		});
		expect(pan.x - first.x).toBe(50);
		expect(pan.y - first.y).toBe(-25);
		const resize = readBackgroundCameraFn({
			x: 0,
			y: 90,
			zoom,
			width: 1000,
			height: 700,
		});
		expect(resize.x - 500).toBe(first.x - 400);
		expect(resize.y - 350).toBe(first.y - 300);
		expect(resize.zoom).toBe(first.zoom);
	}
});
