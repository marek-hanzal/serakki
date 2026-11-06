import { readAtmosphereSweepFn } from "~/atmosphere/fn/readAtmosphereSweepFn";
import { blendAtmosphereLightingFn } from "~/atmosphere/fn/blendAtmosphereLightingFn";
import { expect, it } from "vitest";
import { DefaultAtmosphereLighting } from "~/atmosphere/constant/DefaultAtmosphereLighting";
import { readAtmosphereLightingFn } from "~/atmosphere/fn/readAtmosphereLightingFn";
import { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";

it("retimes independent ground and Item light across custom dawn and midnight", () => {
	const reference = {
		...DefaultAtmosphereLighting,
		dawn: {
			...DefaultAtmosphereLighting.dawn,
			fog: {
				ambientColor: "#D9E4EC",
				density: 0.65,
				height: 0.7,
			},
		},
		day: {
			boardOcclusionColor: "#AA7733",
			maxBrightness: 0.9,
			bloom: 0,
			saturation: 1,
			body: {
				angle: 225,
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
			boardOcclusionColor: "#241B30",
			maxBrightness: 0.9,
			bloom: 0,
			saturation: 0.5,
			body: {
				angle: 225,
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
				width: 1,
			},
			dawn: {
				time: 480,
				duration: 180,
				width: 1,
			},
			noon: {
				time: 840,
				duration: 90,
				width: 1,
			},
			dusk: {
				time: 1200,
				duration: 60,
				width: 1,
			},
		},
	};
	const lighting = AtmosphereLightingSchema.parse(authored);
	const day = readAtmosphereLightingFn(reference, 720);
	expect(day.boardOcclusionColor).toBe(0xaa7733);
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
	const mist = readAtmosphereLightingFn(lighting, 570);
	expect(day.bodies[0]?.angle).toBe(225);
	expect(mist.bodies.map((body) => body.angle)).toEqual([
		180,
		270,
	]);
	const evening = readAtmosphereLightingFn(lighting, 1230);
	expect(evening.bodies.map((body) => body.angle)).toEqual([
		270,
		180,
	]);
	expect(evening.bodies[0]?.strength).toBeCloseTo(0.14);
	expect(evening.bodies[1]?.strength).toBeCloseTo(0.09);
	expect(mist.fog).toEqual({
		ambientColor: 0xd9e4ec,
		density: 0.65,
		height: 0.7,
	});
	const fading = blendAtmosphereLightingFn(mist, day, 0.5);
	expect(fading.fog).toEqual({
		ambientColor: 0xd9e4ec,
		density: 0.325,
		height: 0.7,
	});
	expect(blendAtmosphereLightingFn(mist, day, 1).fog).toBeUndefined();
	expect(
		AtmosphereLightingSchema.safeParse({
			...authored,
			timing: {
				...authored.timing,
				dawn: {
					time: 800,
					duration: 180,
					width: 1,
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
		timing: {
			midnight: {
				...DefaultAtmosphereLighting.timing.midnight,
				width: 0.3,
			},
			dawn: {
				...DefaultAtmosphereLighting.timing.dawn,
				width: 0.3,
			},
			noon: {
				...DefaultAtmosphereLighting.timing.noon,
				width: 0.3,
			},
			dusk: {
				...DefaultAtmosphereLighting.timing.dusk,
				width: 0.3,
			},
		},
		sweep: {
			angle: 0,
			irregularity: 0,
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
		expect(center.maxBrightness).toBe(time === 765 ? 1 : 0.9);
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
	// A full-width peak spans the Board instead of collapsing into a brief local spike.
	for (const phase of [
		"midnight",
		"dawn",
		"noon",
		"dusk",
	] as const) {
		const window = DefaultAtmosphereLighting.timing[phase];
		const wide = {
			...lighting,
			timing: {
				...lighting.timing,
				[phase]: {
					...window,
					width: 1,
				},
			},
		};
		for (const x of [
			0,
			0.5,
			1,
		]) {
			const sample = readAtmosphereLightingFn(wide, window.time + window.duration / 2, {
				x,
				y: 0.5,
				aspectRatio: 21 / 9,
			});
			expect(sample.board).toEqual({
				color: Number.parseInt(wide[phase].board.color.slice(1), 16),
				intensity: wide[phase].board.intensity,
			});
		}
	}
	const narrowerNoon = {
		...DefaultAtmosphereLighting,
		sweep: lighting.sweep,
		timing: {
			...DefaultAtmosphereLighting.timing,
			noon: {
				...DefaultAtmosphereLighting.timing.noon,
				width: 0.5,
			},
		},
	};
	const widerNoon = {
		...narrowerNoon,
		timing: {
			...narrowerNoon.timing,
			noon: {
				...narrowerNoon.timing.noon,
				width: 1,
			},
		},
	};
	const left = {
		x: 0.1,
		y: 0.5,
		aspectRatio: 21 / 9,
	};
	expect(readAtmosphereLightingFn(narrowerNoon, 765, left).board).not.toEqual(
		readAtmosphereLightingFn(widerNoon, 765, left).board,
	);
	for (const time of [
		0,
		30,
		60,
		90,
		360,
		390,
		420,
		450,
		720,
		810,
		1080,
		1110,
		1140,
		1170,
	]) {
		expect(readAtmosphereLightingFn(narrowerNoon, time, left)).toEqual(
			readAtmosphereLightingFn(widerNoon, time, left),
		);
	}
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
		boardOcclusionColor: 0,
		bodies: [
			{
				angle: 0,
				strength: 0.3,
			},
		],
	};
	const to = {
		...sample,
		boardOcclusionColor: 0xffffff,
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
	expect(blendAtmosphereLightingFn(from, to, 0.5).boardOcclusionColor).toBe(0xbababa);
	for (const lighting of [
		{
			type: "off",
			shadowCapacity: 1,
			maxBrightness: 1,
			boardOcclusionColor: "#241B30",
		},
		{
			type: "fixed",
			shadowCapacity: 1,
			frame: {
				...DefaultAtmosphereLighting.day,
				boardOcclusionColor: "#241B30",
			},
		},
	] as const)
		expect(
			readAtmosphereLightingFn(AtmosphereLightingSchema.parse(lighting), 600)
				.boardOcclusionColor,
		).toBe(0x241b30);
});
