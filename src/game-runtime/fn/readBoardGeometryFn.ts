import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { SpaceGeometry } from "~/space/type/SpaceGeometry";

/** Only an initialized instance's active definition owns its playable cells. */
export const readBoardGeometryFn = ({
	config,
	runtime,
	space,
}: {
	readonly config: GameConfig;
	readonly space: string;
	readonly runtime: RuntimeSchema.Type;
}): SpaceGeometry | undefined => {
	if (!Object.hasOwn(runtime.spaceUidByInstance, space)) return undefined;
	return config.spaces.find(({ uid }) => uid === runtime.spaceUidByInstance[space]);
};
