import { createSpaceExecutionStateFx } from "~/space/fx/createSpaceExecutionStateFx";
import { discardItemProductionFn } from "~/production-job/fn/discardItemProductionFn";
import type { GameEventSchema } from "~/game-event/schema/GameEventSchema";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { destroyInventoriesFx } from "~/space/fx/destroyInventoriesFx";
import { Effect } from "effect";
import { SpaceNotFoundError } from "~/space/error/SpaceNotFoundError";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { createRuntimeItemFx } from "~/game-runtime/fx/createRuntimeItemFx";
import { createRuntimeItemIdFx } from "~/game-runtime/fx/createRuntimeItemIdFx";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { resolveItemFx } from "~/item-resolution/fx/resolveItemFx";

export namespace resetSpaceRuntimeFx {
	export interface Props {
		readonly runtime: RuntimeSchema.Type;
		readonly space: string;
		readonly spaceUid: IdSchema.Type;
		readonly creatingOwnerItemId?: IdSchema.Type;
	}
	export interface Result {
		readonly runtime: RuntimeSchema.Type;
		readonly removed: readonly RuntimeItemSchema.Type[];
		readonly evacuation?: GameEventSchema.CurrentSpaceChanged;
	}
}

/** Rebuilds exactly one Board instance; discarded contents/work produce no lifecycle effects. */
export const resetSpaceRuntimeFx = Effect.fnUntraced(function* ({
	runtime,
	space,
	spaceUid,
	creatingOwnerItemId,
}: resetSpaceRuntimeFx.Props) {
	const config = yield* GameConfigFx;
	const definition = config.spaces?.find((entry) => entry.uid === spaceUid);
	if (definition === undefined)
		return yield* new SpaceNotFoundError({
			spaceUid,
		});
	if (!Object.hasOwn(runtime.spaceUidByInstance, space)) {
		const global = config.spaces?.some(
			({ uid }) =>
				readSpaceInstanceIdFn({
					spaceUid: uid,
				}) === space,
		);
		const owned =
			creatingOwnerItemId !== undefined &&
			runtime.items.some(({ id }) => id === creatingOwnerItemId) &&
			space ===
				readSpaceInstanceIdFn({
					spaceUid,
					ownerItemId: creatingOwnerItemId,
				});
		if (!global && !owned)
			return yield* new SpaceNotFoundError({
				space,
			});
	}
	const execution = yield* createSpaceExecutionStateFx(definition);
	const executions = Object.fromEntries(
		Object.entries(runtime.spaceExecutionByInstance ?? {}).filter(([key]) => key !== space),
	);
	if (execution !== undefined) executions[space] = execution;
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
					scope: "board",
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
			spaceExecutionByInstance: Object.keys(executions).length === 0 ? undefined : executions,
			...(runtime.atmosphereBySpace === undefined
				? {}
				: {
						atmosphereBySpace: Object.fromEntries(
							Object.entries(runtime.atmosphereBySpace).filter(
								([key]) => key !== space,
							),
						),
					}),
			spaceUidByInstance: {
				...runtime.spaceUidByInstance,
				[space]: spaceUid,
			},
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
