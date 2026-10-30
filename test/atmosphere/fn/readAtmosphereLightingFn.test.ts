import { readAtmosphereSweepFn } from "~/atmosphere/fn/readAtmosphereSweepFn";
import { blendAtmosphereLightingFn } from "~/atmosphere/fn/blendAtmosphereLightingFn";
import { expect, it } from "vitest";
import { DefaultAtmosphereLighting } from "~/atmosphere/constant/DefaultAtmosphereLighting";
import { readAtmosphereLightingFn } from "~/atmosphere/fn/readAtmosphereLightingFn";
import { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";

it("retimes independent ground and Item light across custom dawn and midnight", () => {
	const reference = {
		...DefaultAtmosphereLighting,
		day: {
			saturation: 1,
			body: {
				angle: 270,
				strength: 0.28,
			},
			board: {
				color: "#FFFFFF",
				intensity: 0.8,
			},
			items: {
				color: "#AA5500",
				intensity: 0.2,
			},
		},
		night: {
			saturation: 0.5,
			body: {
				angle: 270,
				strength: 0.18,
			},
			board: {
				color: "#334477",
				intensity: 0.3,
			},
			items: {
				color: "#554466",
				intensity: 0.05,
			},
		},
	};
	const authored = {
		...reference,
		timing: {
			midnight: {
				time: 1380,
				duration: 90,
			},
			dawn: {
				time: 480,
				duration: 180,
			},
			noon: {
				time: 840,
				duration: 90,
			},
			dusk: {
				time: 1200,
				duration: 60,
			},
		},
	};
	const lighting = AtmosphereLightingSchema.parse(authored);
	const day = readAtmosphereLightingFn(reference, 720);
	expect(day.board).toEqual({
		color: 0xffffff,
		intensity: 0.8,
	});
	expect(day.items).toEqual({
		color: 0xaa5500,
		intensity: 0.2,
	});
	expect(readAtmosphereLightingFn(lighting, 570)).toEqual(
		readAtmosphereLightingFn(reference, 405),
	);
	expect(readAtmosphereLightingFn(lighting, 1230)).toEqual(
		readAtmosphereLightingFn(reference, 1125),
	);
	expect(readAtmosphereLightingFn(lighting, 15)).toEqual(readAtmosphereLightingFn(reference, 75));
	expect(
		AtmosphereLightingSchema.safeParse({
			...authored,
			timing: {
				...authored.timing,
				dawn: {
					time: 800,
					duration: 180,
				},
			},
		}).success,
	).toBe(false);
	expect(
		AtmosphereLightingSchema.safeParse({
			...authored,
			timing: {
				...authored.timing,
				dawn: authored.timing.dusk,
				dusk: authored.timing.dawn,
			},
		}).success,
	).toBe(false);
});

// Uniform clock coverage cannot detect a reversed, camera-relative or unfinished spatial front.
it("moves each phase color across the Board while night reduces ambient without capping local lights", () => {
	const lighting = {
		...DefaultAtmosphereLighting,
		sweep: {
			angle: 0,
			softness: 0.3,
			irregularity: 0,
			aspectRatio: 21 / 9,
		},
	};
	for (const time of [
		405,
		765,
		1125,
		45,
	]) {
		const left = readAtmosphereLightingFn(lighting, time, {
			x: 0.15,
			y: 0.5,
			aspectRatio: 21 / 9,
		});
		const center = readAtmosphereLightingFn(lighting, time, {
			x: 0.5,
			y: 0.5,
			aspectRatio: 21 / 9,
		});
		const right = readAtmosphereLightingFn(lighting, time, {
			x: 0.85,
			y: 0.5,
			aspectRatio: 21 / 9,
		});
		expect(center.board.color).not.toBe(right.board.color);
		expect(center.board.color).not.toBe(left.board.color);
		expect(center.maxBrightness).toBeLessThanOrEqual(0.9);
	}
	const endLeft = readAtmosphereLightingFn(lighting, 1170, {
		x: 0,
		y: 0,
		aspectRatio: 21 / 9,
	});
	const endRight = readAtmosphereLightingFn(lighting, 1170, {
		x: 1,
		y: 1,
		aspectRatio: 21 / 9,
	});
	expect(endLeft).toEqual(endRight);
	expect(endLeft.maxBrightness).toBe(0.9);
	expect(endLeft.board.intensity).toBeLessThan(
		readAtmosphereLightingFn(lighting, 600).board.intensity,
	);
	expect(readAtmosphereLightingFn(lighting, 600).maxBrightness).toBe(0.9);
});

// The front angle is a Board-space direction, so moving one physical cell on either axis has equal weight at 45°.
it("preserves physical front direction on a wide Board and coalesces unchanged directional shadows", () => {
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
	const sample = readAtmosphereLightingFn(DefaultAtmosphereLighting, 600);
	const from = {
		...sample,
		bodies: [
			{
				angle: 0,
				strength: 0.3,
			},
		],
	};
	const to = {
		...sample,
		maxBrightness: 0.5,
		bodies: [
			{
				angle: 360,
				strength: 0.3,
			},
		],
	};
	expect(blendAtmosphereLightingFn(from, to, 0.5).bodies).toEqual(from.bodies);
	expect(blendAtmosphereLightingFn(from, to, 0).maxBrightness).toBe(0.9);
	expect(blendAtmosphereLightingFn(from, to, 0.5).maxBrightness).toBe(0.7);
	expect(blendAtmosphereLightingFn(from, to, 1).maxBrightness).toBe(0.5);
});
