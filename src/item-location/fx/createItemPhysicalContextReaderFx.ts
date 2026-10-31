import { Effect } from "effect";

import { readRuntimeItemByIdFx } from "~/game-runtime/fx/readRuntimeItemByIdFx";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { JobSchema } from "~/line-execution/schema/JobSchema";

import type { RuntimeOwnershipLookup } from "~/game-runtime/type/RuntimeOwnershipLookup";

import { readItemPhysicalAncestryFx } from "~/item-location/fx/readItemPhysicalAncestryFx";

const indexFirstIdentityFn = <
	Value extends {
		readonly id: IdSchema.Type;
	},
>(
	values: readonly Value[],
): ReadonlyMap<IdSchema.Type, Value> => {
	const byId = new Map<IdSchema.Type, Value>();
	for (const value of values) {
		if (!byId.has(value.id)) byId.set(value.id, value);
	}
	return byId;
};

/** One pinned query owns these lazy identity lookups; direct roots never construct either index. */
export const createItemPhysicalContextReaderFx = (runtime: RuntimeSchema.Type) =>
	Effect.sync(() => {
		let itemsById: ReadonlyMap<IdSchema.Type, RuntimeItemSchema.Type> | undefined;
		let jobsById: ReadonlyMap<IdSchema.Type, JobSchema.Type> | undefined;
		const lookup: RuntimeOwnershipLookup = {
			readItemFx: (itemId) =>
				Effect.suspend(() => {
					itemsById ??= indexFirstIdentityFn(runtime.items);
					const item = itemsById.get(itemId);
					// Canonical lookup still owns the typed missing-item rejection.
					return item === undefined
						? readRuntimeItemByIdFx({
								itemId,
								runtime,
							})
						: Effect.succeed(item);
				}),
			readJobFx: (jobId) =>
				Effect.sync(() => {
					jobsById ??= indexFirstIdentityFn(runtime.jobs);
					return jobsById.get(jobId);
				}),
		};
		return {
			readFx: (item: RuntimeItemSchema.Type) =>
				readItemPhysicalAncestryFx({
					item,
					runtime,
					lookup,
				}),
		} as const;
	});
