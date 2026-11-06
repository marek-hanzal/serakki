import { Effect, Option } from "effect";
import type { GameEventSchema } from "~/game-event/schema/GameEventSchema";

import type { IdSchema } from "~/game-value/schema/IdSchema";
import { settleJobRuntimeFx } from "~/production-job/fx/settleJobRuntimeFx";
import { ItemNotOnBoardError } from "~/item-location/error/ItemNotOnBoardError";
import type { JobRuntimeItemSchema } from "~/game-runtime/schema/JobRuntimeItemSchema";
import type { ReservedRuntimeItemSchema } from "~/game-runtime/schema/ReservedRuntimeItemSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import { LocationScopeEnumSchema } from "~/item-location/schema/LocationScopeEnumSchema";
import { JobNotFoundError } from "~/production-job/error/JobNotFoundError";
import { JobNotReadyError } from "~/production-job/error/JobNotReadyError";
import { makeJobSettlementRandomFx } from "~/production-job/fx/makeJobSettlementRandomFx";
import { readItemLineUseFn } from "~/item-definition/fn/readItemLineUseFn";
import { narrowBoardRuntimeItemFn } from "~/game-runtime/fn/narrowBoardRuntimeItemFn";
import { removeRuntimeItemIdentityFx } from "~/game-runtime/fx/removeRuntimeItemIdentityFx";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { RuntimeItemIndexFx } from "~/game-runtime/context/RuntimeItemIndexFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

const isJobRuntimeItemFn = (item: RuntimeItemSchema.Type): item is JobRuntimeItemSchema.Type =>
	item.location.scope === LocationScopeEnumSchema.enum.Job;

const isReservedRuntimeItemFn = (
	item: RuntimeItemSchema.Type,
): item is ReservedRuntimeItemSchema.Type =>
	item.location.scope === LocationScopeEnumSchema.enum.Reserved;

interface CompleteJobTransitionProps {
	jobId: IdSchema.Type;
	runtime: RuntimeSchema.Type;
}

/**
 * Applies one ready Production output and returns its reservations.
 * Output conditions share this completion's input snapshot, including earlier Tick
 * transitions but excluding this completion's partial candidate.
 */
export const completeJobTransitionFx = Effect.fnUntraced(function* ({
	jobId,
	runtime,
}: CompleteJobTransitionProps) {
	const job = runtime.jobs.find((candidate) => candidate.id === jobId);
	if (job === undefined)
		return yield* Effect.fail(
			new JobNotFoundError({
				jobId,
			}),
		);
	if (job.remainingMs !== 0)
		return yield* Effect.fail(
			new JobNotReadyError({
				jobId: job.id,
				remainingMs: job.remainingMs,
			}),
		);

	const runtimeItemIndex = Option.getOrUndefined(yield* Effect.serviceOption(RuntimeItemIndexFx));
	const ownerSlot =
		runtimeItemIndex?.findSlotFn(runtime.items, job.ownerItemId) ??
		runtime.items.findIndex((item) => item.id === job.ownerItemId);
	const runtimeOwner = runtime.items[ownerSlot];
	if (runtimeOwner === undefined)
		return yield* Effect.die(new Error(`Job ${job.id} owner is missing.`));
	const owner = Option.getOrUndefined(narrowBoardRuntimeItemFn(runtimeOwner));
	const completionOwner = owner;
	if (completionOwner === undefined)
		return yield* Effect.fail(
			new ItemNotOnBoardError({
				itemId: runtimeOwner.id,
				location: runtimeOwner.location,
			}),
		);
	const line = readItemLineUseFn({
		item: completionOwner.item,
		executionUid: job.executionUid,
	});
	if (line?.type !== "production")
		return yield* Effect.die(
			new Error(`Job ${job.id} Production ${job.executionUid} is missing.`),
		);
	const consumedItems: JobRuntimeItemSchema.Type[] = [];
	const reservations: ReservedRuntimeItemSchema.Type[] = [];
	const population = runtimeItemIndex?.peekPopulationFn(runtime.items);
	const length = population === undefined ? runtime.items.length : population.held.length;
	// Topology narrows candidates; scope and Job membership remain current snapshot values.
	for (let ordinal = 0; ordinal < length; ordinal += 1) {
		const item = runtime.items[population === undefined ? ordinal : population.held[ordinal]];
		if (isJobRuntimeItemFn(item) && item.location.jobId === job.id) consumedItems.push(item);
		if (isReservedRuntimeItemFn(item) && item.location.jobId === job.id)
			reservations.push(item);
	}
	let completionRuntime = {
		...runtime,
		jobs: runtime.jobs.filter((candidate) => candidate.id !== job.id),
	} satisfies RuntimeSchema.Type;
	const removalEvents: GameEventSchema.Type[] = [];
	for (const consumedItem of consumedItems) {
		if (!completionRuntime.items.some((item) => item.id === consumedItem.id)) continue;
		const removed = yield* removeRuntimeItemIdentityFx({
			ownershipRuntime: runtime,
			item: consumedItem,
			runtime: completionRuntime,
		});
		completionRuntime = removed.runtime;
		removalEvents.push(...removed.events);
	}
	const completion = yield* makeJobSettlementRandomFx({
		job,
		lineUid: line.lineUid,
		program: settleJobRuntimeFx({
			ownershipRuntime: runtime,
			job,
			lineOutcome: line.outcome,
			owner: completionOwner,
			reservations,
			runtime: completionRuntime,
		}).pipe(
			Effect.provideService(RuntimeFx, {
				read: Effect.succeed(runtime),
			}),
		),
	});
	return {
		facts: [
			...removalEvents,
			...completion.facts,
		],
		runtime: completion.runtime,
	};
});
