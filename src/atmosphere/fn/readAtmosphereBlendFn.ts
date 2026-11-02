import type { AtmosphereSchema } from "~/atmosphere/schema/AtmosphereSchema";
import type { AtmosphereTransitionBlendSchema } from "~/atmosphere/schema/AtmosphereTransitionBlendSchema";
import type { AtmosphereEnvironment } from "~/atmosphere/type/AtmosphereEnvironment";

/** Hydrates the bounded source palette without changing its assignment identity or captured front. */
export const readAtmosphereBlendFn = ({
	atmospheres,
	blend,
}: {
	readonly atmospheres: readonly AtmosphereSchema.Type[];
	readonly blend: AtmosphereTransitionBlendSchema.Type | undefined;
}): AtmosphereEnvironment.Blend | undefined => {
	if (blend === undefined) return undefined;
	const readLightingFn = (uid: string) =>
		atmospheres.find((definition) => definition.uid === uid)?.lighting;
	const front = blend.front;
	return {
		source: blend,
		atmospheres: blend.atmospheres.map(({ atmosphereUid, weight }) => ({
			lighting: readLightingFn(atmosphereUid),
			weight,
		})),
		front:
			front === undefined
				? undefined
				: {
						from: readLightingFn(front.fromAtmosphereUid),
						to: readLightingFn(front.atmosphereUid),
						progress: front.progress,
						sweep: front.sweep,
						weight: front.weight,
					},
	};
};
