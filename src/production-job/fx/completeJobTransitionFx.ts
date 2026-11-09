import { assertItemAvailableFx } from "~/game-runtime/fx/assertItemAvailableFx";
import { Effect, Option } from "effect";
import { NonExhaustiveError } from "ts-pattern";

import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { EngineFact } from "~/game-event/type/EngineFact";
import { applyOutcomeTableFx } from "~/outcome/fx/applyOutcomeTableFx";
import { resolveOutcomeTableFx } from "~/outcome/fx/resolveOutcomeTableFx";
import { JobNotFoundError } from "~/production-job/error/JobNotFoundError";
import { JobNotReadyError } from "~/production-job/error/JobNotReadyError";
import { makeJobSettlementRandomFx } from "~/production-job/fx/makeJobSettlementRandomFx";
import type { JobSchema } from "~/production-job/schema/JobSchema";
import { readProductionLineFn } from "~/production/fn/readProductionLineFn";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { RuntimeItemIndexFx } from "~/game-runtime/context/RuntimeItemIndexFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

interface CompleteJobTransitionProps {
	jobId: IdSchema.Type;
	runtime: RuntimeSchema.Type;
}

/** A reusable prefix must contain the same Job objects in the same order. */
const readJobAppendStartFn = (
	detached: readonly JobSchema.Type[],
	settled: readonly JobSchema.Type[],
) => {
	if (settled === detached) return detached.length;
	if (settled.length <= detached.length) return undefined;
	for (let ordinal = 0; ordinal < detached.length; ordinal++)
		if (settled[ordinal] !== detached[ordinal]) return undefined;
	return detached.length;
};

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
	const owner = runtime.items[ownerSlot];
	if (owner === undefined) return yield* Effect.die(new Error(`Job ${job.id} owner is missing.`));
	yield* assertItemAvailableFx(owner);
	const line = readProductionLineFn({
		item: owner.item,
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
	return yield* makeJobSettlementRandomFx({
		job,
		lineUid: line.uid,
		program: Effect.gen(function* () {
			const outcome = yield* resolveOutcomeTableFx({
				definitions: owner.item,
				ownerItemId: owner.id,
				subject: owner,
				origin: owner.location,
				contextRuntime: runtime,
				outcome: line.outcome,
			});
			const applied = yield* applyOutcomeTableFx({
				outcome,
				runtime: completionRuntime,
			});
			switch (applied.type) {
				case "block":
					return yield* Effect.fail(applied.error);
				case "success":
					return {
						runtime: applied.runtime,
						jobAppendStart: readJobAppendStartFn(
							completionRuntime.jobs,
							applied.runtime.jobs,
						),
						facts:
							applied.effects.length === 0
								? []
								: [
										{
											type: "outcome:applied",
											originItemId: owner.id,
											effects: applied.effects,
										} satisfies EngineFact,
									],
					};
				default:
					throw new NonExhaustiveError(applied satisfies never);
			}
		}).pipe(
			Effect.provideService(RuntimeFx, {
				read: Effect.succeed(runtime),
			}),
		),
	});
});
