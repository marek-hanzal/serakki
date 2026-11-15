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
	readonly space: number;
	readonly runtime: RuntimeSchema.Type;
}): SpaceGeometry.Prepared | undefined => {
	const row = runtime.spaces.find(({ id }) => id === space);
	return row === undefined ? undefined : config.spaces.find(({ uid }) => uid === row.activeDef);
};
