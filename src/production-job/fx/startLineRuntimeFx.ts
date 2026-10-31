import { Effect } from "effect";
import { match } from "ts-pattern";

import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { TimeSchema } from "~/game-value/schema/TimeSchema";
import { reconcileOutboundDeliveriesRuntimeFx } from "~/production-delivery/fx/reconcileOutboundDeliveriesRuntimeFx";
import { settleActionUnitValuesFx } from "~/production-action/fx/settleActionUnitValuesFx";
import { attemptUnitsLineFx } from "~/production-action/fx/attemptUnitsLineFx";
import type { EngineFact } from "~/game-event/type/EngineFact";
import { applyInputRunPlanFx } from "~/production-input/fx/applyInputRunPlanFx";
import { JobQueueFullError } from "~/production-job/error/JobQueueFullError";
import { createJobIdFx } from "~/production-job/fx/createJobIdFx";
import { resolveLineStartFx } from "~/production-job/fx/resolveLineStartFx";
import type { JobSchema } from "~/production-job/schema/JobSchema";
import { LineRunUnavailableError } from "~/production-job/error/LineRunUnavailableError";
import type { LineRun } from "~/production-job/type/LineRun";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeEventResult } from "~/game-runtime/type/RuntimeEventResult";

const assertLineStartReadyFx = Effect.fn("assertLineStartReadyFx")(function* ({
	resolution,
}: {
	readonly resolution: resolveLineStartFx.Result;
}) {
	const plan = resolution.run.plan;
	if (plan === undefined) {
		return yield* Effect.fail(
			new LineRunUnavailableError({
				ownerItemId: resolution.ownerItemId,
				executionUid: resolution.executionUid,
				reason: match(resolution.run)
					.with(
						{
							runtimeMs: undefined,
						},
						() => "invalid-runtime" as const,
					)
					.with(
						{
							enable: false,
						},
						() => "disabled" as const,
					)
					.otherwise(() => undefined),
			}),
		);
	}
	if (!resolution.queue.available) {
		return yield* Effect.fail(
			new JobQueueFullError({
				ownerItemId: resolution.ownerItemId,
				maxQueueSize: resolution.queue.capacity,
				queueSize: resolution.queue.used,
			}),
		);
	}
	if (!resolution.ready) {
		return yield* Effect.fail(
			new LineRunUnavailableError({
				ownerItemId: resolution.ownerItemId,
				executionUid: resolution.executionUid,
			}),
		);
	}

	return plan satisfies LineRun.Plan;
});

const createJobFx = Effect.fn("createJobFx")(function* ({
	ownerItemId,
	executionUid,
	lineUid,
	durationMs,
}: {
	readonly ownerItemId: IdSchema.Type;
	readonly executionUid: IdSchema.Type;
	readonly lineUid: IdSchema.Type;
	readonly durationMs: TimeSchema.Type;
}) {
	return {
		id: yield* createJobIdFx(),
		ownerItemId,
		executionUid,
		lineUid,
		durationMs,
		remainingMs: durationMs,
	} satisfies JobSchema.Type;
});

const applyLineRunPlanFx = Effect.fn("applyLineRunPlanFx")(function* ({
	job,
	plan,
	runtime,
}: {
	readonly job: JobSchema.Type;
	readonly plan: LineRun.Plan;
	readonly runtime: RuntimeSchema.Type;
}) {
	return yield* Effect.reduce(
		plan.input,
		(): RuntimeEventResult => ({
			events: [],
			runtime,
		}),
		(state, input, inputIndex) =>
			!state.runtime.jobs.some((entry) => entry.id === job.id)
				? Effect.succeed(state)
				: applyInputRunPlanFx({
						jobId: job.id,
						ownerItemId: plan.ownerItemId,
						executionUid: plan.executionUid,
						inputIndex,
						plan: input,
						runtime: state.runtime,
					}).pipe(
						Effect.map((result) => ({
							events: [
								...state.events,
								...result.events,
							],
							runtime: result.runtime,
						})),
					),
	);
});

const applyLineUnitPlansFx = Effect.fn("applyLineUnitPlansFx")(function* ({
	job,
	plan,
	runtime,
}: {
	readonly job: JobSchema.Type;
	readonly plan: LineRun.Plan;
	readonly runtime: RuntimeSchema.Type;
}) {
	if (!runtime.jobs.some((entry) => entry.id === job.id))
		return {
			runtime,
			facts: [],
		};
	const spent = yield* settleActionUnitValuesFx({
		units: plan.input.flatMap(({ units }) =>
			units === undefined
				? []
				: [
						units,
					],
		),
		runtime,
	});
	const depletedOwner = spent.depletedItemIds.includes(job.ownerItemId);
	let draft = depletedOwner
		? {
				...spent.runtime,
				jobs: spent.runtime.jobs.map((candidate) =>
					candidate.id === job.id
						? {
								...candidate,
								depletedOwner: true as const,
							}
						: candidate,
				),
			}
		: spent.runtime;
	const facts: EngineFact[] = [
		...spent.facts,
	];
	for (const itemId of spent.depletedItemIds) {
		if (itemId === job.ownerItemId) continue;
		const reaction = yield* attemptUnitsLineFx({
			itemId,
			runtime: draft,
			randomSeed: `serakki:production-payer:v1:${job.id}:${itemId}`,
		});
		draft = reaction.runtime;
		facts.push(...reaction.facts);
	}
	return {
		runtime: draft,
		facts,
	};
});

export namespace startLineRuntimeFx {
	export interface Props {
		ownerItemId: IdSchema.Type;
		executionUid: IdSchema.Type;
		runtime: RuntimeSchema.Type;
	}
}
/**
 * Canonical internal start pipeline used by direct starts and queue dispatch.
 *
 * Job identity is created before inputs move because consumed and reserved
 * material locations refer to it. Input ownership and unit spending commit together.
 * A self-payment zero receipt waits for this real Job; other payer reactions settle
 * only after all this start's input changes have been prepared.
 */
export const startLineRuntimeFx = Effect.fn("startLineRuntimeFx")(function* ({
	ownerItemId,
	executionUid,
	runtime,
}: startLineRuntimeFx.Props) {
	const resolution = yield* resolveLineStartFx({
		ownerItemId,
		executionUid,
		runtime,
	});
	const plan = yield* assertLineStartReadyFx({
		resolution,
	});
	const job = yield* createJobFx({
		ownerItemId,
		executionUid,
		lineUid: plan.lineUid,
		durationMs: plan.runtimeMs,
	});
	const jobRuntime = {
		...runtime,
		jobs: [
			...runtime.jobs,
			job,
		],
	} satisfies RuntimeSchema.Type;
	const inputTransition = yield* applyLineRunPlanFx({
		job,
		plan,
		runtime: jobRuntime,
	});
	const spent = yield* applyLineUnitPlansFx({
		job,
		plan,
		runtime: inputTransition.runtime,
	}).pipe(
		Effect.provideService(RuntimeFx, {
			read: Effect.succeed(runtime),
		}),
	);
	const reconciledRuntime = yield* reconcileOutboundDeliveriesRuntimeFx({
		runtime: spent.runtime,
	});
	return [
		spent.runtime.jobs.find((candidate) => candidate.id === job.id) ?? job,
		reconciledRuntime,
		[
			...inputTransition.events,
			...spent.facts,
		],
	] as const;
});
