import { expect, it } from "vitest";
import { DefaultAtmosphereLighting } from "~/atmosphere/constant/DefaultAtmosphereLighting";
import { readAtmosphereLightingFn } from "~/atmosphere/fn/readAtmosphereLightingFn";
import { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";

it("retimes colors, light and shadows together across a custom dawn and a phase spanning midnight", () => {
	const reference = {
		...DefaultAtmosphereLighting,
		variation: {
			...DefaultAtmosphereLighting.variation,
			cycles: 0,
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
