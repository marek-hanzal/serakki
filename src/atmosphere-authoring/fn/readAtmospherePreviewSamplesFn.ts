import type { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";
import { match } from "ts-pattern";

/** Frozen samples follow authored phase windows; transition midpoints expose their peak accent. */
export const readAtmospherePreviewSamplesFn = (lighting: AtmosphereLightingSchema.Type) =>
	match(lighting)
		.with(
			{
				type: "cycle",
			},
			(lighting) => {
				const betweenFn = (
					from: typeof lighting.timing.dawn,
					to: typeof lighting.timing.noon,
				) =>
					(from.time +
						from.duration +
						((to.time - from.time - from.duration + 1440) % 1440) / 2) %
					1440;
				return [
					{
						label: "Day",
						time: betweenFn(lighting.timing.dawn, lighting.timing.noon),
					},
					{
						label: "Night",
						time: betweenFn(lighting.timing.dusk, lighting.timing.midnight),
					},
					...[
						{
							label: "Dawn",
							phase: lighting.timing.dawn,
						},
						{
							label: "Dusk",
							phase: lighting.timing.dusk,
						},
						{
							label: "Noon",
							phase: lighting.timing.noon,
						},
						{
							label: "Midnight",
							phase: lighting.timing.midnight,
						},
					].map(({ label, phase }) => ({
						label,
						time: (phase.time + phase.duration / 2) % 1440,
					})),
				] as const;
			},
		)
		.with(
			{
				type: "fixed",
			},
			() =>
				[
					{
						label: "Fixed",
						time: 720,
					},
				] as const,
		)
		.otherwise(
			() =>
				[
					{
						label: "Off",
						time: 720,
					},
				] as const,
		);
