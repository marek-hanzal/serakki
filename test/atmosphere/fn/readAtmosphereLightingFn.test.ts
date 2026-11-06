import { expect, it } from "vitest";
import { blendAtmosphereLightingFn } from "~/atmosphere/fn/blendAtmosphereLightingFn";
import { readAtmosphereLightingFn } from "~/atmosphere/fn/readAtmosphereLightingFn";
import { readAtmosphereSweepFn } from "~/atmosphere/fn/readAtmosphereSweepFn";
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

it("lands on the authored appearance at noon across the Board, with the same blend for background and lighting", () => {
	const lighting = AtmosphereLightingSchema.parse({
		shadowCapacity: 1,
		frames: [
			{
				uid: "point-0",
				title: "All day",
				time: 0,
				frame: night,
				blend: {
					duration: 0,
					angle: null,
					irregularity: 0,
				},
			},
			{
				uid: "point-720",
				title: "Point 720",
				time: 720,
				frame: noon,
				blend: {
					duration: 30,
					angle: 0,
					irregularity: 0,
				},
			},
		],
	});
	const early = {
		x: 0,
		y: 0.5,
		aspectRatio: 21 / 9,
	};
	const late = {
		...early,
		x: 1,
	};
	const old = readAtmosphereLightingFn(lighting, 0);
	expect(readAtmosphereLightingFn(lighting, 690, early)).toEqual(old);
	expect(readAtmosphereLightingFn(lighting, 690, late)).toEqual(old);
	expect(readAtmosphereLightingFn(lighting, 700, early).board.intensity).toBeGreaterThan(0.2);
	expect(readAtmosphereLightingFn(lighting, 700, late)).toEqual(old);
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
	expect(readAtmosphereLightingFn(lighting, 720, early)).toEqual(settled);
	expect(readAtmosphereLightingFn(lighting, 720, late)).toEqual(settled);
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

it("holds outside the incoming window and blends across midnight without admitting overlapping points", () => {
	const lighting = AtmosphereLightingSchema.parse({
		shadowCapacity: 1,
		frames: [
			{
				uid: "point-10",
				title: "Point 10",
				time: 10,
				frame: night,
				blend: {
					duration: 40,
					angle: null,
					irregularity: 0,
				},
			},
			{
				uid: "point-720",
				title: "Point 720",
				time: 720,
				frame: noon,
				blend: {
					duration: 0,
					angle: null,
					irregularity: 0,
				},
			},
		],
	});
	expect(readAtmosphereLightingFn(lighting, 1410).board.intensity).toBe(0.8);
	expect(readAtmosphereLightingFn(lighting, 1430).board.intensity).toBeCloseTo(0.5);
	expect(readAtmosphereLightingFn(lighting, 0).board.intensity).toBeCloseTo(0.29375);
	expect(readAtmosphereLightingFn(lighting, 10).board.intensity).toBe(0.2);

	const [first, second] = lighting.frames;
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
			frames: [
				overlap,
				second,
			],
		}).success,
	).toBe(false);
	expect(
		AtmosphereLightingSchema.safeParse({
			...lighting,
			frames: [
				second,
				second,
			],
		}).success,
	).toBe(false);
	expect(
		readAtmosphereLightingFn(
			{
				...lighting,
				frames: [],
			},
			720,
		).board.intensity,
	).toBe(0);
	expect(
		readAtmosphereLightingFn(
			{
				...lighting,
				frames: [
					first!,
				],
			},
			720,
		).board.intensity,
	).toBe(0.2);
});

it("preserves physical direction on a wide Board and blends the surface ceiling with contact tint", () => {
	const sweep = {
		angle: 45,
		softness: 1,
		irregularity: 0,
	};
	expect(
		readAtmosphereSweepFn(0.5, sweep, {
			x: 0.5 + 1 / 21,
			y: 0.5,
			aspectRatio: 21 / 9,
		}),
	).toBeCloseTo(
		readAtmosphereSweepFn(0.5, sweep, {
			x: 0.5,
			y: 0.5 + 1 / 9,
			aspectRatio: 21 / 9,
		}),
		12,
	);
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
