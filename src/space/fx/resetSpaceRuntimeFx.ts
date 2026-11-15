import { discardItemProductionFn } from "~/production-job/fn/discardItemProductionFn";
import type { GameEventSchema } from "~/game-event/schema/GameEventSchema";
import { destroyInventoriesFx } from "~/space/fx/destroyInventoriesFx";
import { Effect } from "effect";
import { SpaceNotFoundError } from "~/space/error/SpaceNotFoundError";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { createRuntimeItemFx } from "~/game-runtime/fx/createRuntimeItemFx";
import { createRuntimeItemIdFx } from "~/game-runtime/fx/createRuntimeItemIdFx";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import { resolveItemFx } from "~/item-resolution/fx/resolveItemFx";

export namespace resetSpaceRuntimeFx {
	export interface Props {
		readonly runtime: RuntimeSchema.Type;
		readonly space: RuntimeIdSchema.Type;
		readonly spaceUid: IdSchema.Type;
	}
	export interface Result {
		readonly runtime: RuntimeSchema.Type;
		readonly removed: readonly RuntimeItemSchema.Type[];
		readonly evacuation?: GameEventSchema.CurrentSpaceChanged;
	}
}

/** Rebuilds one admitted row; reset retains identity, owner and original creating definition. */
export const resetSpaceRuntimeFx = Effect.fnUntraced(function* ({
	runtime,
	space,
	spaceUid,
}: resetSpaceRuntimeFx.Props) {
	const config = yield* GameConfigFx;
	const definition = config.spaces.find((entry) => entry.uid === spaceUid);
	if (definition === undefined)
		return yield* new SpaceNotFoundError({
			spaceUid,
		});
	if (!runtime.spaces.some((row) => row.id === space))
		return yield* new SpaceNotFoundError({
			space,
		});
	const removed = runtime.items.filter((item) => item.location.space === space);
	const discardedIds = new Set(removed.map((item) => item.id));
	const items = runtime.items.filter((item) => !discardedIds.has(item.id));
	for (const cell of definition.board)
		items.push(
			yield* createRuntimeItemFx({
				id: yield* createRuntimeItemIdFx(),
				item: yield* resolveItemFx({
					itemUid: cell.itemUid,
				}),
				location: {
					space,
					position: {
						x: cell.x,
						y: cell.y,
					},
				},
			}),
		);
	const destroyed = yield* destroyInventoriesFx({
		removedItems: removed,
		runtime: {
			...discardItemProductionFn({
				ownerItemIds: discardedIds,
				runtime,
			}),
			items,
			...(runtime.atmosphereBySpace === undefined
				? {}
				: {
						atmosphereBySpace: Object.fromEntries(
							Object.entries(runtime.atmosphereBySpace).filter(
								([key]) => Number(key) !== space,
							),
						),
					}),
			spaces: runtime.spaces.map((row) =>
				row.id === space
					? {
							...row,
							activeDef: spaceUid,
						}
					: row,
			),
		},
	});
	return {
		runtime: destroyed.runtime,
		evacuation: destroyed.evacuation,
		removed: [
			...removed,
			...destroyed.removed,
		],
	} satisfies resetSpaceRuntimeFx.Result;
});
