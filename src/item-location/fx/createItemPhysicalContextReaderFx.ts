import { Effect, Option } from "effect";
import { RuntimeItemIndexFx } from "~/game-runtime/context/RuntimeItemIndexFx";

import { readRuntimeItemByIdFx } from "~/game-runtime/fx/readRuntimeItemByIdFx";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { JobSchema } from "~/production-job/schema/JobSchema";

import type { RuntimeOwnershipLookup } from "~/game-runtime/type/RuntimeOwnershipLookup";

import { readItemPhysicalAncestryFx } from "~/item-location/fx/readItemPhysicalAncestryFx";
import type { ItemPhysicalContextFx } from "~/item-location/context/ItemPhysicalContextFx";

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

/** One immutable snapshot owns lazy identity lookups; physical origins are never cached. */
export const createItemPhysicalContextReaderFx = (runtime: RuntimeSchema.Type) =>
	Effect.gen(function* () {
		const index = Option.getOrUndefined(yield* Effect.serviceOption(RuntimeItemIndexFx));
		let itemsById: ReadonlyMap<IdSchema.Type, RuntimeItemSchema.Type> | undefined;
		let jobsById: ReadonlyMap<IdSchema.Type, JobSchema.Type> | undefined;
		const lookup: RuntimeOwnershipLookup = {
			readItemFx: (itemId) =>
				Effect.suspend(() => {
					// Reuse exact prepared ordinals; standalone ancestry keeps its lazy map.
					let item: RuntimeItemSchema.Type | undefined;
					if (index?.peekPopulationFn(runtime.items) === undefined) {
						itemsById ??= indexFirstIdentityFn(runtime.items);
						item = itemsById.get(itemId);
					} else item = runtime.items[index.findSlotFn(runtime.items, itemId)];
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
			runtime,
			readFx: (item: RuntimeItemSchema.Type) =>
				readItemPhysicalAncestryFx({
					item,
					runtime,
					lookup,
				}),
		} satisfies ItemPhysicalContextFx.Service;
	});
