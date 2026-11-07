import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { discardItemProductionFn } from "~/production-job/fn/discardItemProductionFn";
import type { GameEventSchema } from "~/game-event/schema/GameEventSchema";
import { Effect } from "effect";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";

export namespace destroyInventoriesFx {
	export interface Props {
		readonly removedItems: readonly RuntimeItemSchema.Type[];
		readonly runtime: RuntimeSchema.Type;
	}
	export interface Result {
		readonly runtime: RuntimeSchema.Type;
		readonly removed: readonly RuntimeItemSchema.Type[];
		readonly evacuation?: GameEventSchema.CurrentSpaceChanged;
	}
}

/** Permanently destroys exact owned rooms, their Board contents and nested rooms/work.
 * Destruction dispatches no interior lifecycle or refund effects. */
export const destroyInventoriesFx = Effect.fnUntraced(function* ({
	removedItems,
	runtime,
}: destroyInventoriesFx.Props) {
	const spaces = new Set(removedItems.flatMap((item) => Object.values(item.inventories ?? {})));
	if (spaces.size === 0)
		return {
			runtime,
			removed: [],
		} satisfies destroyInventoriesFx.Result;
	const config = yield* GameConfigFx;
	let addedSpace: boolean;
	do {
		const previousSpaceCount = spaces.size;
		for (const item of runtime.items) {
			if (!spaces.has(item.location.space)) continue;
			for (const space of Object.values(item.inventories ?? {})) spaces.add(space);
		}
		addedSpace = spaces.size > previousSpaceCount;
	} while (addedSpace);
	const removed = runtime.items.filter((item) => spaces.has(item.location.space));
	const discardedIds = new Set(removed.map((item) => item.id));
	const previousSpace =
		runtime.previousSpace !== undefined && !spaces.has(runtime.previousSpace)
			? runtime.previousSpace
			: undefined;
	const evacuation: GameEventSchema.CurrentSpaceChanged | undefined = spaces.has(
		runtime.currentSpace,
	)
		? {
				type: "current-space:changed",
				previousSpace: runtime.currentSpace,
				currentSpace: readSpaceInstanceIdFn({
					spaceUid: config.start.currentSpaceUid,
				}),
				destroyedSpaceUid: runtime.spaceUidByInstance[runtime.currentSpace],
			}
		: undefined;
	return {
		runtime: {
			...discardItemProductionFn({
				ownerItemIds: discardedIds,
				runtime,
			}),
			...(runtime.spaceExecutionByInstance === undefined
				? {}
				: {
						spaceExecutionByInstance: Object.fromEntries(
							Object.entries(runtime.spaceExecutionByInstance).filter(
								([space]) => !spaces.has(space),
							),
						),
					}),
			...(runtime.atmosphereBySpace === undefined
				? {}
				: {
						atmosphereBySpace: Object.fromEntries(
							Object.entries(runtime.atmosphereBySpace).filter(
								([space]) => !spaces.has(space),
							),
						),
					}),
			currentSpace: evacuation?.currentSpace ?? runtime.currentSpace,
			previousSpace,
			items: runtime.items.filter((item) => !discardedIds.has(item.id)),
			spaceUidByInstance: Object.fromEntries(
				Object.entries(runtime.spaceUidByInstance).filter(([space]) => !spaces.has(space)),
			),
		},
		removed,
		evacuation,
	} satisfies destroyInventoriesFx.Result;
});
