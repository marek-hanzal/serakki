import { expect, it } from "vitest";
import { DefaultAtmosphereLighting } from "~/atmosphere/constant/DefaultAtmosphereLighting";
import { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";
import { readAtmosphereCyclePositionFn } from "~/atmosphere/fn/readAtmosphereCyclePositionFn";
import { readAtmospherePreviewSamplesFn } from "~/atmosphere-authoring/fn/readAtmospherePreviewSamplesFn";

it("keeps labelled previews at the same phase when authored windows move across midnight", () => {
	const lighting = AtmosphereLightingSchema.parse({
		...DefaultAtmosphereLighting,
		timing: {
			midnight: {
				time: 1420,
				duration: 60,
			},
			dawn: {
				time: 300,
				duration: 100,
			},
			noon: {
				time: 850,
				duration: 80,
			},
			dusk: {
				time: 1200,
				duration: 40,
			},
		},
	});
	if (lighting.type !== "cycle") throw new Error("Expected cycle fixture.");
	const samples = readAtmospherePreviewSamplesFn(lighting);
	expect(samples).toEqual([
		{
			label: "Day",
			time: 890,
		},
		{
			label: "Night",
			time: 10,
		},
		{
			label: "Dawn",
			time: 350,
		},
		{
			label: "Dusk",
			time: 1220,
		},
	]);
	expect(samples.map(({ time }) => readAtmosphereCyclePositionFn(lighting.timing, time))).toEqual(
		[
			765,
			45,
			405,
			1125,
		],
	);
});
