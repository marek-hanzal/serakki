import type { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";
import type { AtmosphereSamplePosition } from "~/atmosphere/type/AtmosphereSamplePosition";
import { readAtmosphereCyclePositionFn } from "~/atmosphere/fn/readAtmosphereCyclePositionFn";
import { readAtmosphereFrontCoordinateFn } from "~/atmosphere/fn/readAtmosphereFrontCoordinateFn";

const phases = [
	{
		start: 0,
		frame: "midnight",
		from: "night",
		to: "night",
		daylightFrom: 0,
		daylightTo: 0,
	},
	{
		start: 360,
		frame: "dawn",
		from: "night",
		to: "day",
		daylightFrom: 0,
		daylightTo: 1,
	},
	{
		start: 720,
		frame: "noon",
		from: "day",
		to: "day",
		daylightFrom: 1,
		daylightTo: 1,
	},
	{
		start: 1080,
		frame: "dusk",
		from: "day",
		to: "night",
		daylightFrom: 1,
		daylightTo: 0,
	},
] as const;

const smoothFn = (value: number) => {
	const p = Math.max(0, Math.min(1, value));
	return p * p * (3 - 2 * p);
};

/** One authored phase curve for ground, Items and background; coordinates never advance the clock. */
export const readAtmospherePhaseBlendFn = (
	lighting: Extract<
		AtmosphereLightingSchema.Type,
		{
			type: "cycle";
		}
	>,
	gameTime: number,
	position: AtmosphereSamplePosition = {
		x: 0.5,
		y: 0.5,
		aspectRatio: 1,
	},
) => {
	const time = readAtmosphereCyclePositionFn(lighting.timing, gameTime);
	const phase = phases.find(({ start }) => time >= start && time < start + 90);
	const daylight = time >= 450 && time < 1080 ? 1 : 0;
	if (phase === undefined)
		return {
			time,
			spatial: false,
			daylight,
			frames: [
				{
					phase: daylight === 1 ? ("day" as const) : ("night" as const),
					weight: 1,
				},
			],
		};
	const elapsed = (time - phase.start) / 90;
	const width = lighting.timing[phase.frame].width;
	const coordinate = readAtmosphereFrontCoordinateFn(lighting.sweep, position);
	// Half-width entry/exit ramps surround a full-width peak within the existing phase window.
	const progress =
		lighting.sweep.angle === null
			? elapsed
			: Math.max(0, Math.min(1, (elapsed * (1 + 2 * width) - coordinate) / (2 * width)));
	const frames: {
		phase: typeof phase.from | typeof phase.to | typeof phase.frame;
		weight: number;
	}[] = [
		{
			phase: phase.frame,
			weight: 1,
		},
	];
	if (progress < 0.25)
		frames.splice(
			0,
			1,
			{
				phase: phase.from,
				weight: 1 - smoothFn(progress * 4),
			},
			{
				phase: phase.frame,
				weight: smoothFn(progress * 4),
			},
		);
	else if (progress > 0.75)
		frames.splice(
			0,
			1,
			{
				phase: phase.frame,
				weight: 1 - smoothFn(progress * 4 - 3),
			},
			{
				phase: phase.to,
				weight: smoothFn(progress * 4 - 3),
			},
		);

	return {
		time,
		spatial: lighting.sweep.angle !== null,
		daylight: phase.daylightFrom + (phase.daylightTo - phase.daylightFrom) * smoothFn(progress),
		frames,
	};
};
