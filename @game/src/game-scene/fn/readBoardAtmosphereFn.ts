import type { AtmosphereEnvironment } from "~/atmosphere/type/AtmosphereEnvironment";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";

/** Hydrates immutable lighting selected by the canonical Board view. */
export const readBoardAtmosphereFn = ({
	config,
	environment,
}: {
	readonly config: GameConfig;
	readonly environment: GameViewSchema.Environment;
}): AtmosphereEnvironment => {
	const readLightingFn = (uid: number | null) =>
		config.atmospheres.find((definition) => definition.uid === uid)?.lighting;
	const transition = environment.transition;
	return {
		atmosphereUid: environment.atmosphereUid ?? undefined,
		lighting: readLightingFn(environment.atmosphereUid),
		...(transition === undefined
			? {}
			: {
					transition: {
						from: readLightingFn(transition.fromAtmosphereUid),
						progress: transition.elapsedMs / transition.durationMs,
					},
				}),
	};
};
