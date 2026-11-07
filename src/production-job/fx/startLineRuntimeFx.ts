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

const assertLineStartReadyFx = Effect.fnUntraced(function* ({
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
							available: false,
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

const createJobFx = Effect.fnUntraced(function* ({
	ownerItemId,
	executionUid,
	durationMs,
}: {
	readonly ownerItemId: IdSchema.Type;
	readonly executionUid: IdSchema.Type;
	readonly durationMs: TimeSchema.Type;
}) {
	return {
		id: yield* createJobIdFx(),
		ownerItemId,
		executionUid,
		durationMs,
		remainingMs: durationMs,
	} satisfies JobSchema.Type;
});

const applyLineRunPlanFx = Effect.fnUntraced(function* ({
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
	let draft = runtime;
	const events: RuntimeEventResult["events"][number][] = [];
	for (const [inputIndex, input] of [
		...inputs.filter(([, input]) => input.type === "counter"),
		...inputs.filter(([, input]) => input.type === "materials"),
	]) {
		// Consume can destroy the Inventory containing this producer and its captured work.
		if (!draft.jobs.some((candidate) => candidate.id === job.id)) break;
		const applied = yield* applyInputRunPlanFx({
			jobId: job.id,
			ownerItemId: plan.ownerItemId,
			executionUid: plan.executionUid,
			inputIndex,
			plan: input,
			runtime: draft,
		});
		draft = applied.runtime;
		events.push(...applied.events);
	}
	return {
		events,
		runtime: draft,
	} satisfies RuntimeEventResult;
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
 * Job identity precedes input settlement because reservations refer to it.
 * Consume retires its identities; payment, reservations and work commit together.
 */
export const startLineRuntimeFx = Effect.fnUntraced(function* ({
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
