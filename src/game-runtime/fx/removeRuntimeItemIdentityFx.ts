import { destroyInventoriesFx } from "~/space/fx/destroyInventoriesFx";
import { Effect, Option } from "effect";
import type { GameEventSchema } from "~/game-event/schema/GameEventSchema";

import { JobOwnerBusyError } from "~/production-job/error/JobOwnerBusyError";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { RuntimeItemIndexFx } from "~/game-runtime/context/RuntimeItemIndexFx";

interface RemoveRuntimeItemIdentityProps {
	item: RuntimeItemSchema.Type;
	runtime: RuntimeSchema.Type;
}

/** Removes one item identity only when it owns no active work. */
export const removeRuntimeItemIdentityFx = Effect.fnUntraced(function* ({
	item,
	runtime,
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
			}),
		);
	}

	const removedRuntime = {
		...runtime,
		items: runtime.items.filter((candidate) => candidate.id !== item.id),
	} satisfies RuntimeSchema.Type;
	// Aliased IDs still remove every occurrence; only an exact single removal carries ordinals.
	if (removedRuntime.items.length === runtime.items.length - 1)
		index?.shareRemovalFn(runtime.items, removedRuntime.items, ordinal);
	else if (removedRuntime.items.length === runtime.items.length)
		index?.shareTopologyFn(runtime.items, removedRuntime.items);
	const destroyed = yield* destroyInventoriesFx({
		removedItems: [
			liveItem,
		],
		runtime: removedRuntime,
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
