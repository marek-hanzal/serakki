import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import type { GameEventSchema } from "~/game-event/schema/GameEventSchema";
import { Effect } from "effect";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import { readRuntimeOwnershipClosureFn } from "~/game-runtime/fn/readRuntimeOwnershipClosureFn";
import { readPhysicalRootOriginFn } from "~/item-location/fn/readPhysicalRootOriginFn";
import { reconcileOutboundDeliveriesRuntimeFx } from "~/production-delivery/fx/reconcileOutboundDeliveriesRuntimeFx";
import { settleItemDeliveryRuntimeFx } from "~/production-delivery/fx/settleItemDeliveryRuntimeFx";

export namespace destroyInventoriesFx {
	export interface Props {
		readonly removedItems: readonly RuntimeItemSchema.Type[];
		readonly runtime: RuntimeSchema.Type;
		readonly ownershipRuntime?: RuntimeSchema.Type;
	}
	export interface Result {
		readonly runtime: RuntimeSchema.Type;
		readonly removed: readonly RuntimeItemSchema.Type[];
		readonly evacuation?: GameEventSchema.CurrentSpaceChanged;
	}
}

/** Permanently destroys rooms owned by removed identities, including nested rooms and work.
 * Interior contents are discarded without lifecycle settlement. Snapshot ancestry covers jobs
 * already detached by completion while their material roots are still being consumed. */
export const destroyInventoriesFx = Effect.fn("destroyInventoriesFx")(function* ({
	removedItems,
	runtime,
	ownershipRuntime,
}: destroyInventoriesFx.Props) {
	const spaces = new Set(removedItems.flatMap((item) => Object.values(item.inventories ?? {})));
	if (spaces.size === 0)
		return {
			runtime,
			removed: [],
		} satisfies destroyInventoriesFx.Result;
	const config = yield* GameConfigFx;
	const snapshot = ownershipRuntime ?? runtime;
	const liveIds = new Set(runtime.items.map(({ id }) => id));
	const liveJobIds = new Set(runtime.jobs.map(({ id }) => id));
	const items = [
		...runtime.items,
		...snapshot.items.filter(({ id }) => !liveIds.has(id)),
		...removedItems,
	];
	const jobs = [
		...runtime.jobs,
		...snapshot.jobs.filter(({ id }) => !liveJobIds.has(id)),
	];
	let discardedIds: ReadonlySet<string> = new Set();
	let discardedJobs: ReadonlySet<string> = new Set();
	let addedSpace: boolean;
	do {
		const rootItemIds = new Set(
			items
				.filter((item) => {
					const origin = readPhysicalRootOriginFn(item.location);
					return origin !== undefined && spaces.has(origin.space);
				})
				.map((item) => item.id),
		);
		const closure = readRuntimeOwnershipClosureFn({
			rootItemIds,
			items,
			jobs,
		});
		discardedIds = closure.ownerItemIds;
		discardedJobs = closure.jobIds;
		const previousSpaceCount = spaces.size;
		for (const item of items)
			if (discardedIds.has(item.id))
				for (const space of Object.values(item.inventories ?? {})) spaces.add(space);
		addedSpace = spaces.size > previousSpaceCount;
	} while (addedSpace);
	const removed = runtime.items.filter(({ id }) => discardedIds.has(id));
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
	const draft: RuntimeSchema.Type = {
		...runtime,
		...(runtime.spaceExecutionByInstance === undefined
			? {}
			: {
					spaceExecutionByInstance: Object.fromEntries(
						Object.entries(runtime.spaceExecutionByInstance).filter(
							([key]) => !spaces.has(key),
						),
					),
				}),
		...(runtime.atmosphereBySpace === undefined
			? {}
			: {
					atmosphereBySpace: Object.fromEntries(
						Object.entries(runtime.atmosphereBySpace).filter(
							([key]) => !spaces.has(key),
						),
					),
				}),
		currentSpace: evacuation?.currentSpace ?? runtime.currentSpace,
		previousSpace,
		items: runtime.items.filter(({ id }) => !discardedIds.has(id)),
		jobs: runtime.jobs.filter(({ id }) => !discardedJobs.has(id)),
		jobQueue: runtime.jobQueue.filter(({ ownerItemId }) => !discardedIds.has(ownerItemId)),
		defaultProductionByOwnerItemId: Object.fromEntries(
			Object.entries(runtime.defaultProductionByOwnerItemId).filter(
				([id]) => !discardedIds.has(id),
			),
		),
		spaceUidByInstance: Object.fromEntries(
			Object.entries(runtime.spaceUidByInstance).filter(([space]) => !spaces.has(space)),
		),
	};
	let returnedRuntime = draft;
	// A return origin can disappear while its remote home lease and complete identity survive.
	// Compute the full destruction closure first so a destroyed home is never settled or revived.
	for (const item of draft.items) {
		const location = item.location;
		if (
			location.scope !== "delivery" ||
			location.phase !== "returning" ||
			!spaces.has(location.returnFrom.space)
		)
			continue;
		[, returnedRuntime] = yield* settleItemDeliveryRuntimeFx({
			itemId: item.id,
			generation: location.generation,
			runtime: returnedRuntime,
		});
	}
	return {
		runtime: yield* reconcileOutboundDeliveriesRuntimeFx({
			runtime: returnedRuntime,
		}),
		removed,
		evacuation,
	} satisfies destroyInventoriesFx.Result;
});
