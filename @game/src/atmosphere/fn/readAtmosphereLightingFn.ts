import { GameClock } from "~/game-time/constant/GameClock";
import { readCelestialBodiesFn } from "~/lighting/fn/readCelestialBodiesFn";
import { blendAtmosphereLightingFn } from "~/atmosphere/fn/blendAtmosphereLightingFn";
import { readAtmosphereTimelineSegmentFn } from "~/atmosphere/fn/readAtmosphereTimelineSegmentFn";
import type { AtmosphereLightingFrameSchema } from "~/atmosphere/schema/AtmosphereLightingFrameSchema";
import type { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";
import type { AtmosphereLighting } from "~/atmosphere/type/AtmosphereLighting";
import type { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";

const readFrameFn = (
	frame: AtmosphereLightingFrameSchema.Type | undefined,
	shadowCapacity: number,
	time: number,
): AtmosphereLighting => ({
	fog:
		frame?.fog === undefined || frame.fog.density === 0
			? undefined
			: {
					...frame.fog,
					ambientColor: Number.parseInt(frame.fog.ambientColor.slice(1), 16),
				},
	boardOcclusionColor: Number.parseInt((frame?.boardOcclusionColor ?? "#FFFFFF").slice(1), 16),
	bloom: frame?.bloom ?? 0,
	board: {
		color: frame === undefined ? 0xffffff : Number.parseInt(frame.board.color.slice(1), 16),
		intensity: frame?.board.intensity ?? 0,
	},
	items: {
		color: frame === undefined ? 0xffffff : Number.parseInt(frame.items.color.slice(1), 16),
		intensity: frame?.items.intensity ?? 0,
	},
	bodies: readCelestialBodiesFn(time / GameClock.MinuteMs, frame?.body?.strength ?? 0),
	maxBrightness: frame?.maxBrightness ?? 0.9,
	saturation: frame?.saturation ?? 1,
	shadowCapacity,
});

/** Spatially uniform daily lighting shared by the Board scene and the Studio preview; presentation only. */
export const readAtmosphereLightingFn = (
	lighting: AtmosphereLightingSchema.Type | undefined,
	gameTime: GameTimeSchema.Type,
): AtmosphereLighting => {
	const { from, to, progress } = readAtmosphereTimelineSegmentFn(lighting, gameTime);
	const shadowCapacity = lighting?.shadowCapacity ?? 1;
	if (to === undefined) return readFrameFn(from?.frame, shadowCapacity, gameTime);
	if (progress === 1) return readFrameFn(to.frame, shadowCapacity, gameTime);
	return blendAtmosphereLightingFn(
		readFrameFn(from.frame, shadowCapacity, gameTime),
		readFrameFn(to.frame, shadowCapacity, gameTime),
		progress,
	);
};
