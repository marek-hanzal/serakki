import type { LineRun } from "~/production-job/type/LineRun";
import { Effect } from "effect";
import { NonExhaustiveError } from "ts-pattern";
import type { EngineFact } from "~/game-event/type/EngineFact";
import type { GameConfigFx } from "~/game-config/context/GameConfigFx";
import type { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import type { OutcomeRuntimeError } from "~/outcome/context/OutcomeRuntimeFx";
import type { OutcomeRuntimeFx } from "~/outcome/context/OutcomeRuntimeFx";
import { JobOwnerBusyError } from "~/production-job/error/JobOwnerBusyError";
import { applyLineInputsFx } from "~/production-input/fx/applyLineInputsFx";
import { createJobIdFx } from "~/production-job/fx/createJobIdFx";
import { resolveLineStartFx } from "~/production-job/fx/resolveLineStartFx";
import { attemptJobCompletionFx } from "~/production-job/fx/attemptJobCompletionFx";
import type { JobSchema } from "~/production-job/schema/JobSchema";
import { LineRunUnavailableError } from "~/production-job/error/LineRunUnavailableError";

/** Complete payment and paid work publish together. Instant work settles now;
 * a blocked output keeps that paid ready Job for ordinary completion retry. */
export const startLineRuntimeFx: (
	props: LineRun.StartProps,
) => Effect.Effect<
	LineRun.StartResult,
	OutcomeRuntimeError | LineRunUnavailableError,
	GameConfigFx | RuntimeFx | OutcomeRuntimeFx
> = Effect.fnUntraced(function* ({ ownerItemId, productionUid, runtime, ...context }) {
	const resolution = yield* resolveLineStartFx({
		ownerItemId,
		productionUid,
		runtime,
		...context,
	});
	if (resolution.jobs.length > 0)
		return yield* new JobOwnerBusyError({
			ownerItemId,
			jobIds: resolution.jobs.map(({ id }) => id),
		});
	const plan = resolution.run.plan;
	if (plan === undefined) {
		const inputIndex = resolution.run.input.findIndex(({ resolution }) => !resolution.ready);
		return yield* new LineRunUnavailableError({
			ownerItemId,
			productionUid,
			reason: resolution.run.available ? "input-unavailable" : "disabled",
			inputIndex: resolution.run.available && inputIndex >= 0 ? inputIndex : undefined,
		});
	}
	const owner = runtime.items.find(({ id }) => id === ownerItemId);
	if (owner === undefined)
		return yield* Effect.die(new Error(`Admitted Production owner ${ownerItemId} is missing.`));
	const job: JobSchema.Type = {
		id: yield* createJobIdFx(),
		ownerItemId,
		productionUid,
		durationMs: plan.runtimeMs,
		remainingMs: plan.runtimeMs,
	};
	const paid = yield* applyLineInputsFx({
		ownerItemId,
		productionUid,
		input: plan.input,
		runtime: {
			...runtime,
			jobs: [
				...runtime.jobs,
				job,
			],
		},
	});
	// Material destruction can destroy the Inventory containing this producer and its provisional work.
	if (!paid.runtime.jobs.some(({ id }) => id === job.id))
		return {
			job,
			runtime: paid.runtime,
			facts: paid.facts,
		};
	const facts: EngineFact[] = [
		{
			type: "job:admitted",
			space: owner.location.space,
			jobId: job.id,
			ownerItemId,
			itemUid: owner.item.uid,
			productionUid,
		},
		...paid.facts,
	];
	if (job.remainingMs !== 0)
		return {
			job,
			runtime: paid.runtime,
			facts,
		};
	const completion = yield* attemptJobCompletionFx({
		jobId: job.id,
		runtime: paid.runtime,
	}).pipe(
		Effect.catchTags({
			JobNotFoundError: (error) => Effect.die(error),
			JobNotReadyError: (error) => Effect.die(error),
		}),
	);
	switch (completion.type) {
		case "blocked": {
			return {
				job,
				runtime: paid.runtime,
				facts,
			};
		}
		case "completed": {
			return {
				job,
				runtime: completion.runtime,
				facts: [
					...facts,
					{
						type: "job:completed",
						space: owner.location.space,
						jobId: job.id,
						ownerItemId,
						itemUid: owner.item.uid,
						productionUid,
					},
					...completion.facts,
				] satisfies readonly EngineFact[],
			};
		}
		default:
			throw new NonExhaustiveError(completion satisfies never);
	}
});
