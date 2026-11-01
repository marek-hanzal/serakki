import { Effect } from "effect";

import { readRuntimeItemByIdFx } from "~/game-runtime/fx/readRuntimeItemByIdFx";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";

import type { RuntimeOwnershipLookup } from "~/game-runtime/type/RuntimeOwnershipLookup";

export namespace readItemPhysicalAncestryFx {
	export interface Props {
		readonly item: RuntimeItemSchema.Type;
		readonly runtime: RuntimeSchema.Type;
	}

	export interface Result {
		readonly origin: BoardLocationSchema.Type;
	}
}

export const readItemPhysicalAncestryFx = Effect.fnUntraced(function* ({
	item,
	runtime,
	lookup,
}: readItemPhysicalAncestryFx.Props & {
	readonly lookup?: RuntimeOwnershipLookup;
}) {
	let current = item;
	const seen = new Set<IdSchema.Type>();
	while (!seen.has(current.id)) {
		seen.add(current.id);
		const location = current.location;
		// biome-ignore lint/plugin/no-switch: Profiled query ancestry: native dispatch avoids ts-pattern and nested Effect allocation per hop.
		switch (location.scope) {
			case "board":
				return {
					origin: location,
				} satisfies readItemPhysicalAncestryFx.Result;
			case "terminal":
			case "delivery":
				return {
					origin: location.origin,
				} satisfies readItemPhysicalAncestryFx.Result;
			case "input":
			case "stack":
				current = yield* lookup === undefined
					? readRuntimeItemByIdFx({
							itemId: location.ownerItemId,
							runtime,
						})
					: lookup.readItemFx(location.ownerItemId);
				break;
			case "job":
			case "reserved": {
				const job =
					lookup === undefined
						? runtime.jobs.find((candidate) => candidate.id === location.jobId)
						: yield* lookup.readJobFx(location.jobId);
				if (job === undefined)
					return yield* Effect.die(
						new Error(`Item ${current.id} job ${location.jobId} is missing.`),
					);
				current = yield* lookup === undefined
					? readRuntimeItemByIdFx({
							itemId: job.ownerItemId,
							runtime,
						})
					: lookup.readItemFx(job.ownerItemId);
				break;
			}
			default:
				return location satisfies never;
		}
	}
	return yield* Effect.die(new Error(`Item ${item.id} has cyclic ownership.`));
});
