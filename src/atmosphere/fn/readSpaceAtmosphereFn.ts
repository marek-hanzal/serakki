import type { GameConfig } from "~/game-config/type/GameConfig";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { AtmosphereEnvironment } from "~/atmosphere/type/AtmosphereEnvironment";

/** Runtime overrides own weather changes; Space assignment remains the fallback. */
export const readSpaceAtmosphereFn = ({
	config,
	runtime,
	space,
}: {
	readonly config: GameConfig;
	readonly runtime: RuntimeSchema.Type;
	readonly space: number;
}): AtmosphereEnvironment => {
	const state = runtime.atmosphereBySpace?.[space];
	const atmosphereUid =
		state?.atmosphereUid ??
		config.spaces?.find(
			(t) => t.uid === runtime.spaces.find((row) => row.id === space)?.activeDef,
		)?.atmosphereUid;
	const readLightingFn = (uid: number | undefined) =>
		config.atmospheres.find((definition) => definition.uid === uid)?.lighting;
	const lighting = readLightingFn(atmosphereUid);
	const transition = state?.transition;
	return {
		atmosphereUid,
		lighting,
		...(transition === undefined
			? {}
			: {
					transition: {
						from: readLightingFn(transition.fromAtmosphereUid),
						progress: transition.elapsed / transition.duration,
					},
				}),
	};
};
