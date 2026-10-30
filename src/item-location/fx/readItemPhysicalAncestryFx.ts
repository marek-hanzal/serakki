import { Effect } from "effect";
import { match, P } from "ts-pattern";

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
		const origin = yield* match(location)
			.with(
				{
					scope: "board",
				},
				(location) => Effect.succeed(location),
			)
			.with(
				{
					scope: "terminal",
				},
				(location) => Effect.succeed(location.origin),
			)
			.with(
				{
					scope: "delivery",
				},
				(location) => Effect.succeed(location.origin),
			)
			.with(
				{
					scope: P.union("input", "stack"),
				},
				(location) =>
					Effect.gen(function* () {
						current = yield* lookup === undefined
							? readRuntimeItemByIdFx({
									itemId: location.ownerItemId,
									runtime,
								})
							: lookup.readItemFx(location.ownerItemId);
						return undefined;
					}),
			)
			.with(
				{
					scope: P.union("job", "reserved"),
				},
				(location) =>
					Effect.gen(function* () {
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
						return undefined;
					}),
			)
			.exhaustive();
		if (origin !== undefined)
			return {
				origin,
			} satisfies readItemPhysicalAncestryFx.Result;
	}
	return yield* Effect.die(new Error(`Item ${item.id} has cyclic ownership.`));
});
