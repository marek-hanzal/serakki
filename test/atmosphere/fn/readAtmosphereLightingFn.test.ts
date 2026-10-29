import { expect, it } from "vitest";
import { DefaultAtmosphereLighting } from "~/atmosphere/constant/DefaultAtmosphereLighting";
import { readAtmosphereLightingFn } from "~/atmosphere/fn/readAtmosphereLightingFn";
import { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";

it("retimes independent ground and Item light across custom dawn and midnight", () => {
	const reference = {
		...DefaultAtmosphereLighting,
		day: {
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
