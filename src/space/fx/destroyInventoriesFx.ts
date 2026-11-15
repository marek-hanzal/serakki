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

/** Removal follows row ownership transitively; no refund or interior lifecycle is dispatched. */
export const destroyInventoriesFx = Effect.fnUntraced(function* ({
	removedItems,
	runtime,
}: destroyInventoriesFx.Props) {
	const owners = new Set(removedItems.map((item) => item.id));
	const spaces = new Set<number>();
	let added: boolean;
	do {
		const previous = spaces.size;
		for (const row of runtime.spaces)
			if (row.ownerId !== 0 && owners.has(row.ownerId)) spaces.add(row.id);
		for (const item of runtime.items) if (spaces.has(item.location.space)) owners.add(item.id);
		added = spaces.size > previous;
	} while (added);
	if (spaces.size === 0)
		return {
			runtime,
			removed: [],
		} satisfies destroyInventoriesFx.Result;
	const config = yield* GameConfigFx;
	const removed = runtime.items.filter((item) => spaces.has(item.location.space));
	const discardedIds = new Set(removed.map((item) => item.id));
	const previousSpace =
		runtime.previousSpace !== undefined && !spaces.has(runtime.previousSpace)
			? runtime.previousSpace
			: undefined;
	let evacuation: GameEventSchema.CurrentSpaceChanged | undefined;
	if (spaces.has(runtime.currentSpace)) {
		const home = readSpaceInstanceIdFn({
			spaceUid: config.start.currentSpaceUid,
			spaces: runtime.spaces,
		});
		if (home === undefined)
			return yield* Effect.die(new Error("Initialized home Space is missing."));
		evacuation = {
			type: "current-space:changed",
			previousSpace: runtime.currentSpace,
			currentSpace: home,
			destroyedSpaceUid: runtime.spaces.find((row) => row.id === runtime.currentSpace)
				?.activeDef,
		};
	}
	return {
		runtime: {
			...discardItemProductionFn({
				ownerItemIds: discardedIds,
				runtime,
			}),
			...(runtime.atmosphereBySpace === undefined
				? {}
				: {
						atmosphereBySpace: Object.fromEntries(
							Object.entries(runtime.atmosphereBySpace).filter(
								([space]) => !spaces.has(Number(space)),
							),
						),
					}),
			currentSpace: evacuation?.currentSpace ?? runtime.currentSpace,
			previousSpace,
			items: runtime.items.filter((item) => !discardedIds.has(item.id)),
			spaces: runtime.spaces.filter((row) => !spaces.has(row.id)),
		},
		removed,
		evacuation,
	} satisfies destroyInventoriesFx.Result;
});
