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
	const front = blend?.front;
	return {
		atmosphereUid,
		lighting,
		...(transition === undefined
			? {}
			: {
					transition: {
						blend:
							blend === undefined
								? undefined
								: {
										source: blend,
										atmospheres: blend.atmospheres.map(
											({ atmosphereUid, weight }) => ({
												lighting: readLightingFn(atmosphereUid),
												weight,
											}),
										),
										front:
											front === undefined
												? undefined
												: {
														from: readLightingFn(
															front.fromAtmosphereUid,
														),
														to: readLightingFn(front.atmosphereUid),
														progress: front.progress,
														sweep: front.sweep,
														weight: front.weight,
													},
									},
						from: readLightingFn(transition.fromAtmosphereUid),
						progress: transition.elapsed / transition.duration,
						sweep: transition.sweep,
					},
				}),
	};
};
