import { discardRuntimeStackFx } from "./discardRuntimeStackFx";
import { destroyInventoriesFx } from "~/space/fx/destroyInventoriesFx";
import { Effect } from "effect";
import type { GameEventSchema } from "~/game-event/schema/GameEventSchema";

import { reconcileOutboundDeliveriesRuntimeFx } from "~/production-delivery/fx/reconcileOutboundDeliveriesRuntimeFx";
import { JobOwnerBusyError } from "~/production-job/error/JobOwnerBusyError";
import { LocationScopeEnumSchema } from "~/item-location/schema/LocationScopeEnumSchema";
import { discardRuntimeItemIdentityStateFx } from "~/game-runtime/fx/discardRuntimeItemIdentityStateFx";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

interface RemoveRuntimeItemIdentityProps {
	item: RuntimeItemSchema.Type;
	runtime: RuntimeSchema.Type;
	ownershipRuntime?: RuntimeSchema.Type;
}

/** Removes one item identity only when it owns no active or queued work. */
export const removeRuntimeItemIdentityFx = Effect.fn("removeRuntimeItemIdentityFx")(function* ({
	item,
	runtime,
	ownershipRuntime = runtime,
}: RemoveRuntimeItemIdentityProps) {
	const liveItem = runtime.items.find((candidate) => candidate.id === item.id) ?? item;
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

	const discardedStack = yield* discardRuntimeStackFx({
		ownerItemId: item.id,
		runtime,
		ownershipRuntime,
	});
	const withoutIdentityState = yield* discardRuntimeItemIdentityStateFx({
		ownerItemIds: new Set([
			item.id,
		]),
		runtime: discardedStack.runtime,
	});
	const removedRuntime = {
		...withoutIdentityState,
		items: withoutIdentityState.items.filter((candidate) => candidate.id !== item.id),
	} satisfies RuntimeSchema.Type;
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
			...discardedStack.events,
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
