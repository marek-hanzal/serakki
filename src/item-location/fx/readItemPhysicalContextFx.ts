import { Effect } from "effect";
import { match, P } from "ts-pattern";

import { readRuntimeItemByIdFx } from "~/game-runtime/fx/readRuntimeItemByIdFx";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { JobSchema } from "~/production-job/schema/JobSchema";

export namespace readItemPhysicalContextFx {
	export interface Props {
		readonly item: RuntimeItemSchema.Type;
		readonly runtime: RuntimeSchema.Type;
	}

	export interface Result {
		readonly origin: BoardLocationSchema.Type;
	}
}

interface PhysicalContextLookup {
	readonly readItemFx: (itemId: IdSchema.Type) => ReturnType<typeof readRuntimeItemByIdFx>;
	readonly readJobFx: (jobId: IdSchema.Type) => Effect.Effect<JobSchema.Type | undefined>;
}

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

const readPhysicalContextFx = Effect.fnUntraced(function* ({
	item,
	runtime,
	lookup,
}: readItemPhysicalContextFx.Props & {
	readonly lookup?: PhysicalContextLookup;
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
					scope: "input",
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
			} satisfies readItemPhysicalContextFx.Result;
	}
	return yield* Effect.die(new Error(`Item ${item.id} has cyclic ownership.`));
});

/** Follows semantic ownership until it reaches the grid location that physically contains an item. */
export const readItemPhysicalContextFx = Effect.fn("readItemPhysicalContextFx")(
	(props: readItemPhysicalContextFx.Props) => readPhysicalContextFx(props),
);

/** One pinned query owns these lazy identity lookups; direct roots never construct either index. */
export const createItemPhysicalContextReaderFx = (runtime: RuntimeSchema.Type) =>
	Effect.sync(() => {
		let itemsById: ReadonlyMap<IdSchema.Type, RuntimeItemSchema.Type> | undefined;
		let jobsById: ReadonlyMap<IdSchema.Type, JobSchema.Type> | undefined;
		const lookup: PhysicalContextLookup = {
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
				readPhysicalContextFx({
					item,
					runtime,
					lookup,
				}),
		} as const;
	});
