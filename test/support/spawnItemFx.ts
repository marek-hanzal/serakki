import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { planStartFx } from "~/game-start/fx/planStartFx";
import { resolveSpaceInstanceFx } from "~/space/fx/resolveSpaceInstanceFx";
import { Data, Effect } from "effect";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import { RuntimeIdAllocatorFx } from "~/runtime-identity/context/RuntimeIdAllocatorFx";
import { resolveItemFx } from "~/item-resolution/fx/resolveItemFx";
import { readGridLocationItemAtFn } from "~/item-location/fn/readGridLocationItemAtFn";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { createRuntimeItemFx } from "~/game-runtime/fx/createRuntimeItemFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";

class TestLocationOccupiedError extends Data.TaggedError("TestLocationOccupiedError")<{
	itemId: RuntimeIdSchema.Type;
	location: BoardLocationSchema.Type;
}> {}

export namespace spawnItemFx {
	export interface Props {
		itemUid: IdSchema.Type;
		spaceUid: IdSchema.Type;
		ownerItemId?: RuntimeIdSchema.Type;
		position: BoardLocationSchema.Type["position"];
	}
}

/** Admit the named Board and issue a real Item identity; exact occupied cells still reject. */
export const spawnItemFx = Effect.fn("spawnItemFx")(function* ({
	itemUid,
	spaceUid,
	ownerItemId,
	position,
}: spawnItemFx.Props) {
	const item = yield* resolveItemFx({
		itemUid,
	});
	const config = yield* GameConfigFx;
	return yield* modifyRuntimeFx((currentRuntime) =>
		Effect.gen(function* () {
			const started =
				currentRuntime.spaces.length === 0
					? yield* planStartFx({
							runtime: currentRuntime,
							start: config.start,
						})
					: undefined;
			const admitted = yield* resolveSpaceInstanceFx({
				spaceUid,
				ownerItemId,
				runtime: started?.runtime ?? currentRuntime,
			});
			if (admitted === undefined)
				return yield* Effect.die("Test spawn names a missing owner");
			const location = {
				space: admitted.space,
				position,
			};
			const occupant = readGridLocationItemAtFn({
				items: admitted.runtime.items,
				location,
			});
			if (occupant !== undefined)
				return yield* new TestLocationOccupiedError({
					itemId: occupant.id,
					location,
				});
			const id = yield* (yield* RuntimeIdAllocatorFx).issue;
			const runtimeItem = yield* createRuntimeItemFx({
				id,
				item,
				location,
			});
			return [
				runtimeItem,
				{
					...admitted.runtime,
					items: [
						...admitted.runtime.items,
						runtimeItem,
					],
				},
				started?.facts ?? [],
			] as const;
		}),
	);
});
