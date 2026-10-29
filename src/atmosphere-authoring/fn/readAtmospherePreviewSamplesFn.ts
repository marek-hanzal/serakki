import type { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";

/** Frozen samples follow authored phase windows; transition midpoints expose their peak accent. */
export const readAtmospherePreviewSamplesFn = (lighting: AtmosphereLightingSchema.Type) => {
	if (lighting.type !== "cycle")
		return [
			{
				label: lighting.type === "fixed" ? "Fixed" : "Off",
				time: 720,
			},
		];
	return [
		{
			label: "Day",
			phase: lighting.timing.noon,
		},
		{
			label: "Night",
			phase: lighting.timing.midnight,
		},
		{
			label: "Dawn",
			phase: lighting.timing.dawn,
		},
		{
			label: "Dusk",
			phase: lighting.timing.dusk,
		},
	].map(({ label, phase }) => ({
		label,
		time: (phase.time + phase.duration / 2) % 1440,
	}));
};
