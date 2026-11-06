import { blendAtmosphereLightingFn } from "~/atmosphere/fn/blendAtmosphereLightingFn";
import { readAtmosphereTimelineFn } from "~/atmosphere/fn/readAtmosphereTimelineFn";
import type { AtmosphereLightingFrameSchema } from "~/atmosphere/schema/AtmosphereLightingFrameSchema";
import type { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";
import type { AtmosphereLighting } from "~/atmosphere/type/AtmosphereLighting";
import type { AtmosphereSamplePosition } from "~/atmosphere/type/AtmosphereSamplePosition";
import type { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";

const readFrameFn = (
	frame: AtmosphereLightingFrameSchema.Type | undefined,
	shadowCapacity: number,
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
	bodies:
		frame?.body === undefined
			? []
			: [
					frame.body,
				],
	maxBrightness: frame?.maxBrightness ?? 0.9,
	saturation: frame?.saturation ?? 1,
	shadowCapacity,
});

/** Shared engine/render sample. Spatial coordinates stay normalized to the whole Board through camera movement. */
export const readAtmosphereLightingFn = (
	lighting: AtmosphereLightingSchema.Type | undefined,
	gameTime: GameTimeSchema.Type,
	position?: AtmosphereSamplePosition,
): AtmosphereLighting => {
	const { from, to, progress } = readAtmosphereTimelineFn(lighting, gameTime, position);
	const shadowCapacity = lighting?.shadowCapacity ?? 1;
	if (to === undefined || progress === 0) return readFrameFn(from, shadowCapacity);
	if (progress === 1) return readFrameFn(to, shadowCapacity);
	return blendAtmosphereLightingFn(
		readFrameFn(from, shadowCapacity),
		readFrameFn(to, shadowCapacity),
		progress,
	);
};
