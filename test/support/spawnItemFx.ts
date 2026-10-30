import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { resolveSpaceInstanceFx } from "~/space/fx/resolveSpaceInstanceFx";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Array, Data, Effect, Option, pipe } from "effect";

import type { IdSchema } from "~/game-value/schema/IdSchema";
import { resolveItemFx } from "~/item-resolution/fx/resolveItemFx";
import { readGridLocationClaimAtFn } from "~/item-location/fn/readGridLocationClaimAtFn";
import { readGridLocationClaimsFn } from "~/item-location/fn/readGridLocationClaimsFn";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { createRuntimeItemFx } from "~/game-runtime/fx/createRuntimeItemFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

class ItemAlreadyExistsError extends Data.TaggedError("ItemAlreadyExistsError")<{
	itemId: IdSchema.Type;
}> {}

class TestLocationOccupiedError extends Data.TaggedError("TestLocationOccupiedError")<{
	itemId: IdSchema.Type;
	location: BoardLocationSchema.Type;
}> {}

export namespace spawnItemFx {
	export interface Props {
		id: IdSchema.Type;
		itemUid: IdSchema.Type;
		location: BoardLocationSchema.Type;
	}
}

/**
 * Atomically creates one new live item at an unoccupied location.
 */
export const spawnItemFx = Effect.fn("spawnItemFx")(function* ({
	id,
	itemUid,
	location,
}: spawnItemFx.Props) {
	const item = yield* resolveItemFx({
		itemUid,
	});
	const runtimeItem = yield* createRuntimeItemFx({
		id,
		item,
		location,
	});
	const config = yield* GameConfigFx;
	return yield* modifyRuntimeFx((currentRuntime) => {
		return Effect.gen(function* () {
			const initial = Object.hasOwn(
				currentRuntime.spaceUidByInstance,
				currentRuntime.currentSpace,
			)
				? undefined
				: yield* resolveSpaceInstanceFx({
						spaceUid: config.start.currentSpaceUid,
						runtime: currentRuntime,
					});
			const initializedRuntime = initial?.runtime ?? currentRuntime;
			const definition = config.spaces.find(
				({ uid }) =>
					readSpaceInstanceIdFn({
						spaceUid: uid,
					}) === location.space,
			);
			const admitted =
				definition === undefined
					? undefined
					: yield* resolveSpaceInstanceFx({
							spaceUid: definition.uid,
							runtime: initializedRuntime,
						});
			const runtime = admitted?.runtime ?? initializedRuntime;
			const duplicate = pipe(
				runtime.items,
				Array.findFirst((candidate) => candidate.id === id),
				Option.getOrUndefined,
			);
			if (duplicate !== undefined) {
				return yield* Effect.fail(
					new ItemAlreadyExistsError({
						itemId: id,
					}),
				);
			}

			const claim = readGridLocationClaimAtFn({
				claims: readGridLocationClaimsFn({
					runtime,
				}),
				location,
			});
			if (claim !== undefined) {
				return yield* Effect.fail(
					new TestLocationOccupiedError({
						itemId: claim.itemId,
						location,
					}),
				);
			}

			const nextRuntime = {
				...runtime,
				items: [
					...runtime.items,
					runtimeItem,
				],
			} satisfies RuntimeSchema.Type;

			return [
				runtimeItem,
				nextRuntime,
			] as const;
		});
	});
});
