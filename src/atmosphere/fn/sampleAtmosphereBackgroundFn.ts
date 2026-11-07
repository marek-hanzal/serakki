import type { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";
import type { AtmosphereEnvironment } from "~/atmosphere/type/AtmosphereEnvironment";
import type { AtmosphereBackgroundSample } from "~/atmosphere/type/AtmosphereBackgroundSample";
import { readAtmosphereTimelineFn } from "~/atmosphere/fn/readAtmosphereTimelineFn";
import { readAtmosphereSweepFn } from "~/atmosphere/fn/readAtmosphereSweepFn";

const sampleDefinitionFn = (
	lighting: AtmosphereLightingSchema.Type | undefined,
	time: number,
): AtmosphereBackgroundSample[] => {
	const { from, to, progress } = readAtmosphereTimelineFn(lighting, time);
	const period = lighting?.backgroundPeriod || undefined;
	if (to === undefined || progress === 0)
		return [
			{
				background: from?.background,
				weight: 1,
				period,
			},
		];
	if (progress === 1)
		return [
			{
				background: to.background,
				weight: 1,
				period,
			},
		];
	return [
		{
			background: from?.background,
			weight: 1 - progress,
			period,
		},
		{
			background: to.background,
			weight: progress,
			period,
		},
	];
};

/** A uniform distant backdrop samples the existing front at its center, never a clamped gameplay cell. */
export const sampleAtmosphereBackgroundFn = (
	environment: AtmosphereEnvironment,
	time: number,
): readonly AtmosphereBackgroundSample[] => {
	const transition = environment.transition;
	if (transition === undefined) return sampleDefinitionFn(environment.lighting, time);
	const position = {
		x: 0.5,
	};
	const progress = readAtmosphereSweepFn(transition.progress, position);
	return [
		...sampleDefinitionFn(transition.from, time).map((sample) => ({
			...sample,
			weight: sample.weight * (1 - progress),
		})),
		...sampleDefinitionFn(environment.lighting, time).map((sample) => ({
			...sample,
			weight: sample.weight * progress,
		})),
	];
};
