import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

/** Destructive room retirement drops paid work, intent and selection without settlement or refunds. */
export const discardItemProductionFn = ({
	ownerItemIds,
	runtime,
}: {
	readonly ownerItemIds: ReadonlySet<IdSchema.Type>;
	readonly runtime: RuntimeSchema.Type;
}): RuntimeSchema.Type => ({
	...runtime,
	jobs: runtime.jobs.filter((job) => !ownerItemIds.has(job.ownerItemId)),
	jobQueue: runtime.jobQueue.filter((request) => !ownerItemIds.has(request.ownerItemId)),
	defaultProductionByOwnerItemId: Object.fromEntries(
		Object.entries(runtime.defaultProductionByOwnerItemId).filter(
			([id]) => !ownerItemIds.has(id),
		),
	),
});
