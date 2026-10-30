import { Effect } from "effect";
import type { GameEventSchema } from "~/game-event/schema/GameEventSchema";
import { readRuntimeOwnershipClosureFn } from "~/game-runtime/fn/readRuntimeOwnershipClosureFn";
import { discardRuntimeItemIdentityStateFx } from "./discardRuntimeItemIdentityStateFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { reconcileOutboundDeliveriesRuntimeFx } from "~/production-delivery/fx/reconcileOutboundDeliveriesRuntimeFx";
import { destroyInventoriesFx } from "~/space/fx/destroyInventoriesFx";

/** Permanent retirement destroys sleeping predecessors and their owned work, never resumes it. */
export const discardRuntimeStackFx = Effect.fn("discardRuntimeStackFx")(function* ({
	ownerItemId,
	runtime,
	ownershipRuntime = runtime,
}: {
	readonly ownerItemId: IdSchema.Type;
	readonly runtime: RuntimeSchema.Type;
	readonly ownershipRuntime?: RuntimeSchema.Type;
}) {
	// Returning buffers may already have detached the top. Current child links still own
	// retirement; an old ownership snapshot would incorrectly recapture a restored form.
	const predecessors = runtime.items.filter(
		(item) => item.location.scope === "stack" && item.location.ownerItemId === ownerItemId,
	);
	if (predecessors.length === 0)
		return {
			runtime,
			events: [],
		};
	const closure = readRuntimeOwnershipClosureFn({
		rootItemIds: new Set(predecessors.map((item) => item.id)),
		items: runtime.items,
		jobs: runtime.jobs,
	});
	const removed = runtime.items.filter((item) => closure.ownerItemIds.has(item.id));
	const detached = yield* discardRuntimeItemIdentityStateFx({
		ownerItemIds: closure.ownerItemIds,
		runtime: {
			...runtime,
			items: runtime.items.filter((item) => !closure.ownerItemIds.has(item.id)),
			jobs: runtime.jobs.filter((job) => !closure.jobIds.has(job.id)),
			jobQueue: runtime.jobQueue.filter(
				(request) => !closure.ownerItemIds.has(request.ownerItemId),
			),
		},
	});
	const destroyed = yield* destroyInventoriesFx({
		ownershipRuntime,
		removedItems: removed,
		runtime: detached,
	});
	return {
		runtime: yield* reconcileOutboundDeliveriesRuntimeFx({
			runtime: destroyed.runtime,
		}),
		events: [
			...removed,
			...destroyed.removed,
		].map(
			(snapshot): GameEventSchema.Type => ({
				type: "item:removed",
				snapshot,
			}),
		),
	};
});
