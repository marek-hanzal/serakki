import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";

export namespace readMaterialStockFn {
	export interface Stock {
		readonly origin: BoardLocationSchema.Type;
		readonly items: readonly RuntimeItemSchema.Type[];
	}
}

/** Prepares ordered eligible Board stock for one explicit owner and Runtime snapshot. */
export const readMaterialStockFn = ({
	owner,
	runtime,
}: {
	readonly owner: {
		readonly id?: IdSchema.Type;
		readonly location: BoardLocationSchema.Type;
	};
	readonly runtime: RuntimeSchema.Type;
}): readMaterialStockFn.Stock => {
	// Pending work already owns its producer identity before a Job starts.
	const busyOwnerItemIds = new Set([
		...runtime.jobs.map((job) => job.ownerItemId),
		...runtime.jobQueue.map((request) => request.ownerItemId),
	]);
	const items: RuntimeItemSchema.Type[] = [];
	for (const candidate of runtime.items) {
		if (
			candidate.id === owner.id ||
			candidate.location.space !== owner.location.space ||
			busyOwnerItemIds.has(candidate.id)
		)
			continue;
		items.push(candidate);
	}
	return {
		origin: owner.location,
		items,
	};
};
