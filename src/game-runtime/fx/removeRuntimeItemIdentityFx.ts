import { destroyInventoriesFx } from "~/space/fx/destroyInventoriesFx";
import { Effect, Option } from "effect";
import type { GameEventSchema } from "~/game-event/schema/GameEventSchema";

import { reconcileOutboundDeliveriesRuntimeFx } from "~/production-delivery/fx/reconcileOutboundDeliveriesRuntimeFx";
import { JobOwnerBusyError } from "~/production-job/error/JobOwnerBusyError";
import { LocationScopeEnumSchema } from "~/item-location/schema/LocationScopeEnumSchema";
import { discardRuntimeItemIdentityStateFx } from "~/game-runtime/fx/discardRuntimeItemIdentityStateFx";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { RuntimeItemIndexFx } from "~/game-runtime/context/RuntimeItemIndexFx";

interface RemoveRuntimeItemIdentityProps {
	item: RuntimeItemSchema.Type;
	runtime: RuntimeSchema.Type;
	ownershipRuntime?: RuntimeSchema.Type;
}

/** Removes one item identity only when it owns no active or queued work. */
export const removeRuntimeItemIdentityFx = Effect.fnUntraced(function* ({
	item,
	runtime,
	ownershipRuntime = runtime,
}: RemoveRuntimeItemIdentityProps) {
	const index = Option.getOrUndefined(yield* Effect.serviceOption(RuntimeItemIndexFx));
	const ordinal =
		index?.findSlotFn(runtime.items, item.id) ??
		runtime.items.findIndex((candidate) => candidate.id === item.id);
	const liveItem = runtime.items[ordinal] ?? item;
	const jobIds = runtime.jobs.filter((job) => job.ownerItemId === item.id).map((job) => job.id);
	if (jobIds.length > 0) {
		return yield* Effect.fail(
			new JobOwnerBusyError({
				ownerItemId: item.id,
				jobIds,
				requestIds: [],
			}),
		);
	}

	const withoutIdentityState = yield* discardRuntimeItemIdentityStateFx({
		ownerItemIds: new Set([
			item.id,
		]),
		runtime,
	});
	const removedRuntime = {
		...withoutIdentityState,
		items: withoutIdentityState.items.filter((candidate) => candidate.id !== item.id),
	} satisfies RuntimeSchema.Type;
	// Aliased IDs still remove every occurrence and keep ordinary fresh reconciliation.
	if (removedRuntime.items.length === withoutIdentityState.items.length - 1)
		index?.shareRemovalFn(withoutIdentityState.items, removedRuntime.items, ordinal);
	else if (removedRuntime.items.length === withoutIdentityState.items.length)
		index?.shareTopologyFn(withoutIdentityState.items, removedRuntime.items);
	const returnFromByOwnerItemId =
		item.location.scope === LocationScopeEnumSchema.enum.Board
			? new Map([
					[
						item.id,
						item.location,
					],
				])
			: undefined;
	const reconciledRuntime = yield* reconcileOutboundDeliveriesRuntimeFx({
		returnFromByOwnerItemId,
		runtime: removedRuntime,
	});
	const destroyed = yield* destroyInventoriesFx({
		ownershipRuntime,
		removedItems: [
			liveItem,
		],
		runtime: reconciledRuntime,
	});
	return {
		runtime: destroyed.runtime,
		events: [
			...(destroyed.evacuation === undefined
				? []
				: [
						destroyed.evacuation,
					]),
			{
				type: "item:removed",
				snapshot: item,
			} satisfies GameEventSchema.Type,
			...destroyed.removed.map(
				(snapshot): GameEventSchema.Type => ({
					type: "item:removed",
					snapshot,
				}),
			),
		],
	};
});
