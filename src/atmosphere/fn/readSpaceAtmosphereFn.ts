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
	const lighting = config.atmospheres.find((a) => a.uid === atmosphereUid)?.lighting;
	const transition = state?.transition;
	return {
		atmosphereUid,
		lighting,
		...(transition === undefined
			? {}
			: {
					transition: {
						from: config.atmospheres.find((a) => a.uid === transition.fromAtmosphereUid)
							?.lighting,
						progress: transition.elapsed / transition.duration,
						sweep: transition.sweep,
					},
				}),
	};
};
