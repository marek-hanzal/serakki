import { assertItemAvailableFx } from "~/game-runtime/fx/assertItemAvailableFx";
import { Effect, Option } from "effect";

import type { IdSchema } from "~/game-value/schema/IdSchema";
import { settleJobRuntimeFx } from "~/production-job/fx/settleJobRuntimeFx";
import { JobNotFoundError } from "~/production-job/error/JobNotFoundError";
import { JobNotReadyError } from "~/production-job/error/JobNotReadyError";
import { makeJobSettlementRandomFx } from "~/production-job/fx/makeJobSettlementRandomFx";
import { readProductionLineFn } from "~/production/fn/readProductionLineFn";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { RuntimeItemIndexFx } from "~/game-runtime/context/RuntimeItemIndexFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

interface CompleteJobTransitionProps {
	jobId: IdSchema.Type;
	runtime: RuntimeSchema.Type;
}

/**
 * Applies one already-paid Production output.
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
	yield* assertItemAvailableFx(runtimeOwner);
	const completionOwner = runtimeOwner;
	const line = readProductionLineFn({
		item: completionOwner.item,
		productionUid: job.productionUid,
	});
	if (line === undefined)
		return yield* Effect.die(
			new Error(`Job ${job.id} Production ${job.productionUid} is missing.`),
		);
	const completionRuntime = {
		...runtime,
		jobs: runtime.jobs.filter((candidate) => candidate.id !== job.id),
	} satisfies RuntimeSchema.Type;
	const completion = yield* makeJobSettlementRandomFx({
		job,
		lineUid: line.uid,
		program: settleJobRuntimeFx({
			contextRuntime: runtime,
			lineOutcome: line.outcome,
			owner: completionOwner,
			runtime: completionRuntime,
		}).pipe(
			Effect.provideService(RuntimeFx, {
				read: Effect.succeed(runtime),
			}),
		),
	});
	return {
		facts: completion.facts,
		runtime: completion.runtime,
	};
});
