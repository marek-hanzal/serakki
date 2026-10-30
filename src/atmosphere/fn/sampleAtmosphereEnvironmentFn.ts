import type { AtmosphereSamplePosition } from "~/atmosphere/type/AtmosphereSamplePosition";
import type { AtmosphereEnvironment } from "~/atmosphere/type/AtmosphereEnvironment";
import type { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";
import { readAtmosphereLightingFn } from "~/atmosphere/fn/readAtmosphereLightingFn";
import { readAtmosphereSweepFn } from "~/atmosphere/fn/readAtmosphereSweepFn";
import { blendAtmosphereLightingFn } from "~/atmosphere/fn/blendAtmosphereLightingFn";

/** Identical spatial sample for canonical facts, artwork and the ground light field. */
export const sampleAtmosphereEnvironmentFn = (
	environment: AtmosphereEnvironment,
	time: GameTimeSchema.Type,
	position: AtmosphereSamplePosition = {
		x: 0.5,
		y: 0.5,
		aspectRatio: 1,
	},
) => {
	const current = readAtmosphereLightingFn(environment.lighting, time, position);
	const transition = environment.transition;
	if (transition === undefined) return current;
	return blendAtmosphereLightingFn(
		readAtmosphereLightingFn(transition.from, time, position),
		current,
		readAtmosphereSweepFn(transition.progress, transition.sweep, position),
	);
};
