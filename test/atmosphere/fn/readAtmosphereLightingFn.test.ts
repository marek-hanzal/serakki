import { expect, it } from "vitest";
import { blendAtmosphereLightingFn } from "~/atmosphere/fn/blendAtmosphereLightingFn";
import { readAtmosphereLightingFn } from "~/atmosphere/fn/readAtmosphereLightingFn";
import { readAtmosphereSweepFn } from "~/atmosphere/fn/readAtmosphereSweepFn";
import { sampleAtmosphereEnvironmentFn } from "~/atmosphere/fn/sampleAtmosphereEnvironmentFn";
import { sampleAtmosphereBackgroundFn } from "~/atmosphere/fn/sampleAtmosphereBackgroundFn";
import { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";
import type { AtmosphereLightingFrameSchema } from "~/atmosphere/schema/AtmosphereLightingFrameSchema";

const night = {
	maxBrightness: 0.9,
	bloom: 0,
	saturation: 0.6,
	boardOcclusionColor: "#241B30",
	board: {
		color: "#334477",
		intensity: 0.2,
	},
	items: {
		color: "#554466",
		intensity: 0.1,
	},
	body: {
		angle: 0,
		strength: 0.3,
	},
} satisfies AtmosphereLightingFrameSchema.Type;

const noon = {
	maxBrightness: 0.5,
	bloom: 0.3,
	saturation: 1,
	boardOcclusionColor: "#FFFFFF",
	board: {
		color: "#FFFFFF",
		intensity: 0.8,
	},
	items: {
		color: "#AA5500",
		intensity: 0.2,
	},
	body: {
		angle: 360,
		strength: 0.3,
	},
	fog: {
		ambientColor: "#D9E4EC",
		density: 0.6,
		height: 0.7,
	},
	background: {
		visible: true,
		color: "#AABBFF",
		scale: 2,
		bloom: 0,
		illumination: {
			color: "#FFFFFF",
			intensity: 0,
		},
		maxBrightness: 1,
		saturation: 1,
	},
} satisfies AtmosphereLightingFrameSchema.Type;

it("blends the whole Board and background throughout the complete incoming daily window", () => {
	const lighting = AtmosphereLightingSchema.parse({
		shadowCapacity: 1,
		phases: [
			{
				uid: "phase-0",
				title: "All day",
				time: 0,
				frame: night,
				blend: {
					duration: 0,
				},
			},
			{
				uid: "phase-720",
				title: "Phase 720",
				time: 720,
				frame: noon,
				blend: {
					duration: 30,
				},
			},
		],
	});
	const old = readAtmosphereLightingFn(lighting, 0);
	const targetBackground = lighting.phases[1]!.frame.background;
	expect(readAtmosphereLightingFn(lighting, 690)).toEqual(old);
	for (const time of [
		690,
		695,
		700,
		705,
		710,
		715,
		719.9999,
		720,
	]) {
		const progress = (time - 690) / 30;
		const sample = readAtmosphereLightingFn(lighting, time);
		expect(sample.board.intensity).toBeCloseTo(0.2 + 0.6 * progress);
		expect(sample.items.intensity).toBeCloseTo(0.1 + 0.1 * progress);
		expect(sample.bloom).toBeCloseTo(0.3 * progress);
		expect(sample.maxBrightness).toBeCloseTo(0.9 - 0.4 * progress);
		for (const x of [
			0,
			0.5,
			1,
		])
			expect(
				sampleAtmosphereEnvironmentFn(
					{
						lighting,
					},
					time,
					{
						x,
					},
				),
			).toEqual(sample);
		expect(
			sampleAtmosphereBackgroundFn(
				{
					lighting,
				},
				time,
			)
				.filter(({ background }) => background === targetBackground)
				.reduce((sum, { weight }) => sum + weight, 0),
		).toBeCloseTo(progress);
		if (time > 690 && time < 720) {
			expect(sample.board.intensity).toBeGreaterThan(0.2);
			expect(sample.board.intensity).toBeLessThan(0.8);
		}
	}
	const center = readAtmosphereLightingFn(lighting, 705);
	expect(center.board.intensity).toBeCloseTo(0.5);
	expect(center.items.intensity).toBeCloseTo(0.15);
	expect(center.maxBrightness).toBeCloseTo(0.7);
	expect(center.bodies).toEqual(old.bodies);
	expect(center.fog).toEqual({
		ambientColor: 0xd9e4ec,
		density: 0.3,
		height: 0.7,
	});
	expect(
		sampleAtmosphereBackgroundFn(
			{
				lighting,
			},
			705,
		).map(({ weight }) => weight),
	).toEqual([
		0.5,
		0.5,
	]);
	const settled = readAtmosphereLightingFn(lighting, 720);
	expect(settled.board).toEqual({
		color: 0xffffff,
		intensity: 0.8,
	});
	expect(settled.items).toEqual({
		color: 0xaa5500,
		intensity: 0.2,
	});
	expect(settled.boardOcclusionColor).toBe(0xffffff);
	expect(readAtmosphereLightingFn(lighting, 1439.9999)).toEqual(settled);
	expect(
		sampleAtmosphereBackgroundFn(
			{
				lighting,
			},
			720,
		),
	).toEqual([
		{
			background: noon.background,
			weight: 1,
		},
	]);
	expect(readAtmosphereLightingFn(lighting, 0)).toEqual(old);
});

it("holds outside the incoming window and blends across midnight without admitting overlapping phases", () => {
	const lighting = AtmosphereLightingSchema.parse({
		shadowCapacity: 1,
		phases: [
			{
				uid: "phase-10",
				title: "Phase 10",
				time: 10,
				frame: night,
				blend: {
					duration: 40,
				},
			},
			{
				uid: "phase-720",
				title: "Phase 720",
				time: 720,
				frame: noon,
				blend: {
					duration: 0,
				},
			},
		],
	});
	expect(readAtmosphereLightingFn(lighting, 1410).board.intensity).toBe(0.8);
	expect(readAtmosphereLightingFn(lighting, 1430).board.intensity).toBeCloseTo(0.5);
	expect(readAtmosphereLightingFn(lighting, 0).board.intensity).toBeCloseTo(0.35);
	expect(readAtmosphereLightingFn(lighting, 10).board.intensity).toBe(0.2);

	const [first, second] = lighting.phases;
	const overlap = {
		...first!,
		blend: {
			...first!.blend,
			duration: 730.0001,
		},
	};
	expect(
		AtmosphereLightingSchema.safeParse({
			...lighting,
			phases: [
				overlap,
				second,
			],
		}).success,
	).toBe(false);
	expect(
		AtmosphereLightingSchema.safeParse({
			...lighting,
			phases: [
				second,
				second,
			],
		}).success,
	).toBe(false);
	expect(
		readAtmosphereLightingFn(
			{
				...lighting,
				phases: [],
			},
			720,
		).board.intensity,
	).toBe(0);
	expect(
		readAtmosphereLightingFn(
			{
				...lighting,
				phases: [
					first!,
				],
			},
			720,
		).board.intensity,
	).toBe(0.2);
});

it("keeps a left-to-right Atmosphere command front and blends the surface ceiling with contact tint", () => {
	const center = {
		x: 0.5,
	};
	expect(readAtmosphereSweepFn(0.5, center)).toBeCloseTo(0.5);
	expect(
		readAtmosphereSweepFn(0.5, {
			...center,
			x: 0,
		}),
	).toBe(1);
	expect(
		readAtmosphereSweepFn(0.5, {
			...center,
			x: 1,
		}),
	).toBe(0);
	const sample = readAtmosphereLightingFn(undefined, 600);
	const from = {
		...sample,
		boardOcclusionColor: 0,
	};
	const to = {
		...sample,
		maxBrightness: 0.5,
	};
	expect(blendAtmosphereLightingFn(from, to, 0.5).maxBrightness).toBe(0.7);
	expect(blendAtmosphereLightingFn(from, to, 0.5).boardOcclusionColor).toBe(0xbababa);
});

it("rejects a duration that would wrap a clock to midnight without changing valid blends", () => {
	const midnight = {
		uid: "midnight",
		title: "Midnight",
		time: 0,
		frame: night,
		blend: {
			duration: 0,
		},
	};
	const midday = {
		uid: "midday",
		title: "Midday",
		time: 720,
		frame: noon,
		blend: {
			duration: 1439.99999,
		},
	};
	expect(
		AtmosphereLightingSchema.safeParse({
			shadowCapacity: 1,
			phases: [
				midnight,
				midday,
			],
		}).success,
	).toBe(false);

	const valid = AtmosphereLightingSchema.parse({
		shadowCapacity: 1,
		phases: [
			{
				...midnight,
				time: 1439.99999,
			},
			{
				...midday,
				blend: {
					duration: 30.125,
				},
			},
		],
	});
	expect(
		valid.phases.map(({ time, blend }) => [
			time,
			blend.duration,
		]),
	).toEqual([
		[
			0,
			0,
		],
		[
			720,
			30.125,
		],
	]);
});
