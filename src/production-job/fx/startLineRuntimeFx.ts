import { Effect } from "effect";

import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { TimeSchema } from "~/game-value/schema/TimeSchema";
import { applyLineInputsFx } from "~/production-input/fx/applyLineInputsFx";
import { JobQueueFullError } from "~/production-job/error/JobQueueFullError";
import { createJobIdFx } from "~/production-job/fx/createJobIdFx";
import { resolveLineStartFx } from "~/production-job/fx/resolveLineStartFx";
import type { JobSchema } from "~/production-job/schema/JobSchema";
import { LineRunUnavailableError } from "~/production-job/error/LineRunUnavailableError";
import type { LineRun } from "~/production-job/type/LineRun";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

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
				productionUid: resolution.productionUid,
				reason: resolution.run.available ? undefined : "disabled",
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
				productionUid: resolution.productionUid,
			}),
		);
	}

	return plan satisfies LineRun.Plan;
});

const createJobFx = Effect.fnUntraced(function* ({
	ownerItemId,
	productionUid,
	durationMs,
}: {
	readonly ownerItemId: IdSchema.Type;
	readonly productionUid: IdSchema.Type;
	readonly durationMs: TimeSchema.Type;
}) {
	return {
		id: yield* createJobIdFx(),
		ownerItemId,
		productionUid,
		durationMs,
		remainingMs: durationMs,
	} satisfies JobSchema.Type;
});

export namespace startLineRuntimeFx {
	export interface Props {
		ownerItemId: IdSchema.Type;
		productionUid: IdSchema.Type;
		runtime: RuntimeSchema.Type;
	}
}
/**
 * Canonical internal start pipeline used by direct starts and queue dispatch.
 *
 * Complete Board input payment and work commit together; no input identity is retained.
 */
export const startLineRuntimeFx = Effect.fnUntraced(function* ({
	ownerItemId,
	productionUid,
	runtime,
}: startLineRuntimeFx.Props) {
	const resolution = yield* resolveLineStartFx({
		ownerItemId,
		productionUid,
		runtime,
	});
	const plan = yield* assertLineStartReadyFx({
		resolution,
	});
	const job = yield* createJobFx({
		ownerItemId,
		productionUid,
		durationMs: plan.runtimeMs,
	});
	const jobRuntime = {
		...runtime,
		jobs: [
			...runtime.jobs,
			job,
		],
	} satisfies RuntimeSchema.Type;
	const inputTransition = yield* applyLineInputsFx({
		lines: [
			{
				ownerItemId,
				productionUid,
				input: plan.input,
			},
		],
		runtime: jobRuntime,
	});
	return [
		job,
		inputTransition.runtime,
		inputTransition.facts,
	] as const;
});
