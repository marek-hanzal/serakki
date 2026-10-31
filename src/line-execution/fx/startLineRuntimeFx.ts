import { Effect } from "effect";
import { match } from "ts-pattern";

import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { TimeSchema } from "~/game-value/schema/TimeSchema";
import { reconcileOutboundDeliveriesRuntimeFx } from "~/production-delivery/fx/reconcileOutboundDeliveriesRuntimeFx";
import { settleActionUnitsFx } from "~/production-action/fx/settleActionUnitsFx";
import { applyInputRunPlanFx } from "~/production-input/fx/applyInputRunPlanFx";
import { JobQueueFullError } from "~/line-execution/error/JobQueueFullError";
import { createJobIdFx } from "~/line-execution/fx/createJobIdFx";
import { resolveLineStartFx } from "~/line-execution/fx/resolveLineStartFx";
import type { JobSchema } from "~/line-execution/schema/JobSchema";
import { LineRunUnavailableError } from "~/line-execution/error/LineRunUnavailableError";
import type { LineRun } from "~/line-execution/type/LineRun";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeEventResult } from "~/game-runtime/type/RuntimeEventResult";
import type { TerminationCauseSchema } from "~/item-terminal/schema/TerminationCauseSchema";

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
	jobId,
	ownerItemId,
	executionUid,
	lineUid,
	durationMs,
	terminalCause,
}: {
	readonly jobId?: IdSchema.Type;
	readonly ownerItemId: IdSchema.Type;
	readonly executionUid: IdSchema.Type;
	readonly lineUid: IdSchema.Type;
	readonly durationMs: TimeSchema.Type;
	readonly terminalCause?: TerminationCauseSchema.Type;
}) {
	return {
		id: jobId ?? (yield* createJobIdFx()),
		ownerItemId,
		executionUid,
		lineUid,
		durationMs,
		remainingMs: durationMs,
		...(terminalCause === undefined
			? {}
			: {
					terminalCause,
				}),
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
	return yield* settleActionUnitsFx({
		actionId: job.id,
		units: plan.input.flatMap(({ units }) =>
			units === undefined
				? []
				: [
						units,
					],
		),
		ownerItemId: job.ownerItemId,
		runtime,
	});
});

export namespace startLineRuntimeFx {
	export interface Props {
		readonly jobId?: IdSchema.Type;
		ownerItemId: IdSchema.Type;
		executionUid: IdSchema.Type;
		runtime: RuntimeSchema.Type;
		terminalCause?: TerminationCauseSchema.Type;
	}
}
/**
 * Canonical internal start pipeline used by direct starts and queue dispatch.
 *
 * Job identity is created before inputs move because consumed and reserved
 * material locations refer to it. Input ownership and unit spending commit together.
 * Terminal line outcome conditions use this start's input snapshot, including prior
 * Tick transitions, rather than the outer transaction or partially applied inputs.
 */
export const startLineRuntimeFx = Effect.fn("startLineRuntimeFx")(function* ({
	jobId,
	ownerItemId,
	executionUid,
	runtime,
	terminalCause,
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
		jobId,
		ownerItemId,
		executionUid,
		lineUid: plan.lineUid,
		durationMs: plan.runtimeMs,
		terminalCause,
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
		job,
		reconciledRuntime,
		[
			...inputTransition.events,
			...spent.facts,
		],
	] as const;
});
