import { Option } from "effect";

import { narrowBoardRuntimeItemFn } from "~/game-runtime/fn/narrowBoardRuntimeItemFn";
import type { BoardRuntimeItemSchema } from "~/game-runtime/schema/BoardRuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";

export namespace readLineInputAutofillStockFn {
	export interface Stock {
		readonly origin: BoardLocationSchema.Type;
		readonly items: readonly BoardRuntimeItemSchema.Type[];
	}
}

/** Prepares ordered eligible Board stock for one explicit owner and Runtime snapshot. */
export const readLineInputAutofillStockFn = ({
	owner,
	runtime,
}: {
	readonly owner: {
		readonly id?: IdSchema.Type;
		readonly location: BoardLocationSchema.Type;
	};
	readonly runtime: RuntimeSchema.Type;
}): readLineInputAutofillStockFn.Stock => {
	// Pending work already owns its producer identity before a Job starts.
	const busyOwnerItemIds = new Set([
		...runtime.jobs.map((job) => job.ownerItemId),
		...runtime.jobQueue.map((request) => request.ownerItemId),
	]);
	const items: BoardRuntimeItemSchema.Type[] = [];
	for (const item of runtime.items) {
		const candidate = Option.getOrUndefined(narrowBoardRuntimeItemFn(item));
		if (candidate === undefined) continue;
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
