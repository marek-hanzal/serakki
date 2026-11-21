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
	const periodMs = lighting?.backgroundPeriodMs || undefined;
	if (to === undefined || progress === 0)
		return [
			{
				background: from?.background,
				weight: 1,
				periodMs,
			},
		];
	if (progress === 1)
		return [
			{
				background: to.background,
				weight: 1,
				periodMs,
			},
		];
	return [
		{
			background: from?.background,
			weight: 1 - progress,
			periodMs,
		},
		{
			background: to.background,
			weight: progress,
			periodMs,
		},
	];
};

/** Daily blends cover the full window; an Atmosphere command samples its spatial front at center. */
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
