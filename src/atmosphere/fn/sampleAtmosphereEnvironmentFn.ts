import type { AtmosphereSamplePosition } from "~/atmosphere/type/AtmosphereSamplePosition";
import type { AtmosphereEnvironment } from "~/atmosphere/type/AtmosphereEnvironment";
import type { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";
import { readAtmosphereLightingFn } from "~/atmosphere/fn/readAtmosphereLightingFn";
import { readAtmosphereSweepFn } from "~/atmosphere/fn/readAtmosphereSweepFn";
import { blendAtmosphereLightingFn } from "~/atmosphere/fn/blendAtmosphereLightingFn";

/** Weighted source energy stays bounded by the catalogue plus at most one captured directional front. */
const sampleSourceFn = (
	transition: NonNullable<AtmosphereEnvironment["transition"]>,
	time: GameTimeSchema.Type,
	position: AtmosphereSamplePosition,
) => {
	const source = transition.blend;
	if (source === undefined)
		return [
			{
				lighting: readAtmosphereLightingFn(transition.from, time, position),
				weight: 1,
			},
		];
	const samples = source.atmospheres.map(({ lighting, weight }) => ({
		lighting: readAtmosphereLightingFn(lighting, time, position),
		weight,
	}));
	if (source.front !== undefined)
		samples.unshift({
			lighting: blendAtmosphereLightingFn(
				readAtmosphereLightingFn(source.front.from, time, position),
				readAtmosphereLightingFn(source.front.to, time, position),
				readAtmosphereSweepFn(source.front.progress, source.front.sweep, position),
			),
			weight: source.front.weight,
		});
	return samples;
};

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
	const progress = readAtmosphereSweepFn(transition.progress, transition.sweep, position);
	return blendAtmosphereLightingFn([
		...sampleSourceFn(transition, time, position).map(({ lighting, weight }) => ({
			lighting,
			weight: weight * (1 - progress),
		})),
		{
			lighting: current,
			weight: progress,
		},
	]);
};
