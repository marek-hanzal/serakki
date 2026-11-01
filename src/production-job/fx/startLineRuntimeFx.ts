import { Effect } from "effect";
import { match } from "ts-pattern";

import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { TimeSchema } from "~/game-value/schema/TimeSchema";
import { reconcileOutboundDeliveriesRuntimeFx } from "~/production-delivery/fx/reconcileOutboundDeliveriesRuntimeFx";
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
	// Payments precede material cleanup: a consumed ownership tree may contain a payer.
	const inputs = Array.from(plan.input.entries());
	return yield* Effect.reduce(
		[
			...inputs.filter(([, input]) => input.type === "counter"),
			...inputs.filter(([, input]) => input.type === "materials"),
		],
		(): RuntimeEventResult => ({
			events: [],
			runtime,
		}),
		(state, [inputIndex, input]) =>
			applyInputRunPlanFx({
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
 * material locations refer to it. Input ownership and work commit together.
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
	const reconciledRuntime = yield* reconcileOutboundDeliveriesRuntimeFx({
		runtime: inputTransition.runtime,
	});
	return [
		job,
		reconciledRuntime,
		inputTransition.events,
	] as const;
});
