import { Effect } from "effect";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { readBoardGeometryFn } from "~/game-runtime/fn/readBoardGeometryFn";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { SpaceNotFoundError } from "~/space/error/SpaceNotFoundError";

/** Resolve exact instance geometry before admitting a playable destination. */
export const readBoardGeometryFx = Effect.fnUntraced(function* ({
	runtime,
	space,
}: {
	readonly runtime: RuntimeSchema.Type;
	readonly space: number;
}) {
	const geometry = readBoardGeometryFn({
		config: yield* GameConfigFx,
		runtime,
		space,
	});
	if (geometry === undefined)
		return yield* new SpaceNotFoundError({
			space,
			spaceUid: runtime.spaces.find(({ id }) => id === space)?.activeDef,
		});
	return geometry;
});
