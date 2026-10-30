import { expect, it } from "vitest";
import { DefaultAtmosphereLighting } from "~/atmosphere/constant/DefaultAtmosphereLighting";
import { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";
import { readAtmosphereCyclePositionFn } from "~/atmosphere/fn/readAtmosphereCyclePositionFn";
import { readAtmospherePreviewSamplesFn } from "~/atmosphere-authoring/fn/readAtmospherePreviewSamplesFn";
import { readAtmosphereLightingFn } from "~/atmosphere/fn/readAtmosphereLightingFn";

it("keeps labelled previews at the same phase when authored windows move across midnight", () => {
	const lighting = AtmosphereLightingSchema.parse({
		...DefaultAtmosphereLighting,
		timing: {
			midnight: {
				time: 1420,
				duration: 60,
				width: 1,
			},
			dawn: {
				time: 300,
				duration: 100,
				width: 1,
			},
			noon: {
				time: 850,
				duration: 80,
				width: 1,
			},
			dusk: {
				time: 1200,
				duration: 40,
				width: 1,
			},
		},
	});
	if (lighting.type !== "cycle") throw new Error("Expected cycle fixture.");
	const samples = readAtmospherePreviewSamplesFn(lighting);
	expect(samples).toEqual([
		{
			label: "Day",
			time: 625,
		},
		{
			label: "Night",
			time: 1330,
		},
		{
			label: "Dawn",
			time: 350,
		},
		{
			label: "Dusk",
			time: 1220,
		},
		{
			label: "Noon",
			time: 890,
		},
		{
			label: "Midnight",
			time: 10,
		},
	]);
	expect(samples.map(({ time }) => readAtmosphereCyclePositionFn(lighting.timing, time))).toEqual(
		[
			585,
			1305,
			405,
			1125,
			765,
			45,
		],
	);
	const sampled = samples.map(({ time }) => readAtmosphereLightingFn(lighting, time));
	expect(sampled[0]?.board.intensity).toBe(lighting.day.board.intensity);
	expect(sampled[1]?.board.intensity).toBe(lighting.night.board.intensity);
	expect(sampled[4]?.board.intensity).toBe(lighting.noon.board.intensity);
	expect(sampled[5]?.board.intensity).toBe(lighting.midnight.board.intensity);
});
