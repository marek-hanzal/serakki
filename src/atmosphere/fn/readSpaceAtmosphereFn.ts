import { readAtmosphereBlendFn } from "~/atmosphere/fn/readAtmosphereBlendFn";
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
	readonly space: string;
}): AtmosphereEnvironment => {
	const state = runtime.atmosphereBySpace?.[space];
	const atmosphereUid =
		state?.atmosphereUid ??
		config.spaces?.find((t) => t.uid === runtime.spaceUidByInstance[space])?.atmosphereUid;
	const readLightingFn = (uid: string | undefined) =>
		config.atmospheres.find((definition) => definition.uid === uid)?.lighting;
	const lighting = readLightingFn(atmosphereUid);
	const transition = state?.transition;
	const blend = transition?.blend;
	return {
		atmosphereUid,
		lighting,
		...(transition === undefined
			? {}
			: {
					transition: {
						blend: readAtmosphereBlendFn({
							atmospheres: config.atmospheres,
							blend,
						}),
						from: readLightingFn(transition.fromAtmosphereUid),
						progress: transition.elapsed / transition.duration,
						sweep: transition.sweep,
					},
				}),
	};
};
