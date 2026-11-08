import { assertItemAvailableFx } from "~/game-runtime/fx/assertItemAvailableFx";
import type { LineRun } from "~/production-job/type/LineRun";
import { Effect } from "effect";
import type { EngineFact } from "~/game-event/type/EngineFact";
import { JobOwnerBusyError } from "~/production-job/error/JobOwnerBusyError";
import { applyLineInputsFx } from "~/production-input/fx/applyLineInputsFx";
import { createJobIdFx } from "~/production-job/fx/createJobIdFx";
import { resolveLineStartFx } from "~/production-job/fx/resolveLineStartFx";
import type { JobSchema } from "~/production-job/schema/JobSchema";
import { LineRunUnavailableError } from "~/production-job/error/LineRunUnavailableError";

/** Start pays the complete recipe and creates work; every Job completes through Tick. */
export const startLineRuntimeFx = Effect.fnUntraced(function* ({
	ownerItemId,
	productionUid,
	runtime,
	...context
}: LineRun.StartProps) {
	const resolution = yield* resolveLineStartFx({
		ownerItemId,
		productionUid,
		runtime,
		...context,
	});
	const owner = runtime.items.find(({ id }) => id === ownerItemId);
	if (owner === undefined)
		return yield* Effect.die(new Error(`Admitted Production owner ${ownerItemId} is missing.`));
	yield* assertItemAvailableFx(owner);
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
	return {
		job,
		runtime: paid.runtime,
		facts,
	};
});
