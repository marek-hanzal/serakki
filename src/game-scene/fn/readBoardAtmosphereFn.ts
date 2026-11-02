import { readAtmosphereBlendFn } from "~/atmosphere/fn/readAtmosphereBlendFn";
import type { AtmosphereEnvironment } from "~/atmosphere/type/AtmosphereEnvironment";
import type { AtmosphereTransitionBlendSchema } from "~/atmosphere/schema/AtmosphereTransitionBlendSchema";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";

/** Hydrates immutable lighting only. The caller preserves blend identity within one assignment revision. */
export const readBoardAtmosphereFn = ({
	config,
	environment,
	blendSource,
}: {
	readonly config: GameConfig;
	readonly environment: GameViewSchema.Environment;
	readonly blendSource?: AtmosphereTransitionBlendSchema.Type;
}): AtmosphereEnvironment => {
	const readLightingFn = (uid: string | null | undefined) =>
		config.atmospheres.find((definition) => definition.uid === uid)?.lighting;
	const transition = environment.transition;
	const blend =
		transition?.source.kind === "blend" ? (blendSource ?? transition.source.blend) : undefined;
	return {
		atmosphereUid: environment.atmosphereUid ?? undefined,
		lighting: readLightingFn(environment.atmosphereUid),
		...(transition === undefined
			? {}
			: {
					transition: {
						from:
							transition.source.kind === "atmosphere"
								? readLightingFn(transition.source.atmosphereUid)
								: undefined,
						progress: transition.progress,
						sweep: transition.sweep,
						blend: readAtmosphereBlendFn({
							atmospheres: config.atmospheres,
							blend,
						}),
					},
				}),
	};
};
