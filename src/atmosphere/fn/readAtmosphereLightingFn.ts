import type { AtmosphereSamplePosition } from "~/atmosphere/type/AtmosphereSamplePosition";
import type { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";
import type { AtmosphereLightingFrameSchema } from "~/atmosphere/schema/AtmosphereLightingFrameSchema";
import type { BodyShadowSchema } from "~/lighting/schema/BodyShadowSchema";
import type { AtmosphereLighting } from "~/atmosphere/type/AtmosphereLighting";
import type { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";
import { readAtmosphereCyclePositionFn } from "~/atmosphere/fn/readAtmosphereCyclePositionFn";
import { readAtmosphereFrontCoordinateFn } from "~/atmosphere/fn/readAtmosphereFrontCoordinateFn";
import { blendAtmosphereLightingFn } from "~/atmosphere/fn/blendAtmosphereLightingFn";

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
const readFrameFn = (
	frame: AtmosphereLightingFrameSchema.Type,
	lighting: AtmosphereLightingSchema.Type,
): AtmosphereLighting => ({
	bloom: frame.bloom,
	board: {
		color: Number.parseInt(frame.board.color.slice(1), 16),
		intensity: frame.board.intensity,
	},
	items: {
		color: Number.parseInt(frame.items.color.slice(1), 16),
		intensity: frame.items.intensity,
	},
	bodies:
		frame.body === undefined
			? []
			: [
					frame.body,
				],
	maxBrightness: frame.maxBrightness,
	saturation: frame.saturation,
	shadowCapacity: lighting.shadowCapacity,
});
const readMovingBodyFn = (
	body: BodyShadowSchema.Type | undefined,
	elapsed: number,
	strength: number,
): readonly BodyShadowSchema.Type[] => {
	if (body === undefined || strength <= 0) return [];
	const progress =
		elapsed < 360 ? smoothFn(elapsed / 360) * 0.5 : 0.5 + smoothFn((elapsed - 450) / 360) * 0.5;
	return [
		{
			angle: (body.angle + (progress - 0.5) * 120 + 360) % 360,
			strength: body.strength * strength,
		},
	];
};

/** Shared engine/render sample. Spatial coordinates stay normalized to the whole Board through camera movement. */
export const readAtmosphereLightingFn = (
	lighting: AtmosphereLightingSchema.Type | undefined,
	gameTime: GameTimeSchema.Type,
	position: AtmosphereSamplePosition = {
		x: 0.5,
		y: 0.5,
		aspectRatio: 1,
	},
): AtmosphereLighting => {
	if (lighting === undefined || lighting.type === "off")
		return {
			bloom: 0,
			bodies: [],
			board: {
				color: 0xffffff,
				intensity: 0,
			},
			items: {
				color: 0xffffff,
				intensity: 0,
			},
			maxBrightness: lighting?.maxBrightness ?? 0.9,
			saturation: 1,
			shadowCapacity: lighting?.shadowCapacity ?? 1,
		};
	if (lighting.type === "fixed") return readFrameFn(lighting.frame, lighting);
	const time = readAtmosphereCyclePositionFn(lighting.timing, gameTime);
	const day = readFrameFn(lighting.day, lighting),
		night = readFrameFn(lighting.night, lighting);
	const phase = phases.find(({ start }) => time >= start && time < start + 90);
	let daylight = time >= 450 && time < 1080 ? 1 : 0;
	let sample = daylight === 1 ? day : night;
	if (phase !== undefined) {
		const elapsed = (time - phase.start) / 90;
		const width = lighting.timing[phase.frame].width;
		const coordinate = readAtmosphereFrontCoordinateFn(lighting.sweep, position);
		// Half-width entry/exit ramps surround a full-width peak. The entire band crosses within the authored window.
		const progress =
			lighting.sweep.angle === null
				? elapsed
				: Math.max(0, Math.min(1, (elapsed * (1 + 2 * width) - coordinate) / (2 * width)));
		const middle = readFrameFn(lighting[phase.frame], lighting);
		sample = middle;
		if (progress < 0.25) {
			sample = blendAtmosphereLightingFn(
				readFrameFn(lighting[phase.from], lighting),
				middle,
				smoothFn(progress * 4),
			);
		} else if (progress > 0.75) {
			sample = blendAtmosphereLightingFn(
				middle,
				readFrameFn(lighting[phase.to], lighting),
				smoothFn(progress * 4 - 3),
			);
		}
		daylight =
			phase.daylightFrom + (phase.daylightTo - phase.daylightFrom) * smoothFn(progress);
	}

	return {
		...sample,
		bodies: [
			...readMovingBodyFn(lighting.day.body, (time - 360 + 1440) % 1440, daylight),
			...readMovingBodyFn(lighting.night.body, (time - 1080 + 1440) % 1440, 1 - daylight),
		],
	};
};
