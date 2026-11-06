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
		y: 0.5,
		aspectRatio: 1,
	};
	const progress = readAtmosphereSweepFn(transition.progress, transition.sweep, position);
	const source: AtmosphereBackgroundSample[] = [];
	const appendFn = (lighting: AtmosphereLightingSchema.Type | undefined, weight: number) => {
		for (const sample of sampleDefinitionFn(lighting, time))
			source.push({
				...sample,
				weight: sample.weight * weight * (1 - progress),
			});
	};
	if (transition.blend === undefined) appendFn(transition.from, 1);
	else {
		for (const sample of transition.blend.atmospheres) appendFn(sample.lighting, sample.weight);
		const front = transition.blend.front;
		if (front !== undefined) {
			const phase = readAtmosphereSweepFn(front.progress, front.sweep, position);
			appendFn(front.from, front.weight * (1 - phase));
			appendFn(front.to, front.weight * phase);
		}
	}
	return [
		...source,
		...sampleDefinitionFn(environment.lighting, time).map((sample) => ({
			...sample,
			weight: sample.weight * progress,
		})),
	];
};
