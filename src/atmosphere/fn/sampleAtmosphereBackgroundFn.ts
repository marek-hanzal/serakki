import { match } from "ts-pattern";
import type { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";
import type { AtmosphereEnvironment } from "~/atmosphere/type/AtmosphereEnvironment";
import type { AtmosphereBackgroundSample } from "~/atmosphere/type/AtmosphereBackgroundSample";
import { readAtmospherePhaseBlendFn } from "~/atmosphere/fn/readAtmospherePhaseBlendFn";
import { readAtmosphereSweepFn } from "~/atmosphere/fn/readAtmosphereSweepFn";

const sampleDefinitionFn = (
	lighting: AtmosphereLightingSchema.Type | undefined,
	time: number,
): AtmosphereBackgroundSample[] =>
	match(lighting)
		.with(undefined, () => [
			{
				weight: 1,
			},
		])
		.with(
			{
				type: "off",
			},
			(value) => [
				{
					background: value.background,
					...(value.backgroundPeriod
						? {
								period: value.backgroundPeriod,
							}
						: {}),
					weight: 1,
				},
			],
		)
		.with(
			{
				type: "fixed",
			},
			(value) => [
				{
					background: value.frame.background,
					...(value.backgroundPeriod
						? {
								period: value.backgroundPeriod,
							}
						: {}),
					weight: 1,
				},
			],
		)
		.with(
			{
				type: "cycle",
			},
			(value) =>
				readAtmospherePhaseBlendFn(value, time).frames.map(({ phase, weight }) => ({
					background: value[phase].background,
					...(value.backgroundPeriod
						? {
								period: value.backgroundPeriod,
							}
						: {}),
					weight,
				})),
		)
		.exhaustive();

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
