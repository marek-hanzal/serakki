import { advanceAtmosphereTransitionsFn } from "~/atmosphere/fn/advanceAtmosphereTransitionsFn";
import { readItemPhysicalContextFx } from "~/item-location/fx/readItemPhysicalContextFx";
import { settleRuntimeNavigationFn } from "~/game-runtime/fn/settleRuntimeNavigationFn";
import { readRuntimeItemByIdFx } from "~/game-runtime/fx/readRuntimeItemByIdFx";
import { isLineAdmissionOpenFn } from "~/line-execution/fn/isLineAdmissionOpenFn";
import { advanceItemSchedulesFx } from "~/item-schedule/fx/advanceItemSchedulesFx";
import { settleTerminalItemsFx } from "~/item-terminal/fx/settleTerminalItemsFx";
import { Effect } from "effect";

import { LocationScopeEnumSchema } from "~/item-location/schema/LocationScopeEnumSchema";
import { advanceDeliveriesRuntimeFx } from "~/production-delivery/fx/advanceDeliveriesRuntimeFx";
import { GameEventEnumSchema } from "~/game-event/schema/GameEventEnumSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { EngineFact } from "~/game-event/type/EngineFact";
import { attemptJobCompletionFx } from "~/line-execution/fx/attemptJobCompletionFx";
import { attemptQueuedLineStartFx } from "~/line-execution/fx/attemptQueuedLineStartFx";
import { resolveJobsStepRunnableFx } from "~/line-execution/fx/resolveJobsStepRunnableFx";
import type { JobSchema } from "~/line-execution/schema/JobSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import { advanceGameTimeFn } from "~/game-time/fn/advanceGameTimeFn";

interface RuntimeStepResult {
	readonly facts: readonly EngineFact[];
	readonly runtime: RuntimeSchema.Type;
}

const sortJobsFn = (jobs: readonly JobSchema.Type[]) =>
	[
		...jobs,
	].sort((first, second) => first.id.localeCompare(second.id));

const readReadyMaterialJobIdsFn = (runtime: RuntimeSchema.Type) =>
	new Set(
		runtime.items.flatMap((item) => {
			if (item.schedule?.remainingDurationMs !== 0 && item.remainingUnits !== 0) return [];
			if (
				item.location.scope !== LocationScopeEnumSchema.enum.Job &&
				item.location.scope !== LocationScopeEnumSchema.enum.Reserved
			)
				return [];
			return [
				item.location.jobId,
			];
		}),
	);

const indexJobsFn = (jobs: readonly JobSchema.Type[]) => {
	const jobsById = new Map<IdSchema.Type, JobSchema.Type>();
	for (const job of jobs) {
		if (!jobsById.has(job.id)) jobsById.set(job.id, job);
	}
	return jobsById;
};

const dispatchQueueRequestFx = Effect.fn("dispatchQueueRequestFx")(function* (
	requestId: IdSchema.Type,
	runtime: RuntimeSchema.Type,
) {
	const attempt = yield* attemptQueuedLineStartFx({
		requestId,
		runtime,
	});
	if (attempt.type !== "started") return attempt;
	const owner = yield* readRuntimeItemByIdFx({
		itemId: attempt.job.ownerItemId,
		runtime,
	});

	return {
		type: "started",
		facts: [
			{
				type: "job:admitted",
				space: (yield* readItemPhysicalContextFx({
					item: owner,
					runtime,
				})).origin.space,
				jobId: attempt.job.id,
				ownerItemId: attempt.job.ownerItemId,
				itemUid: owner.item.uid,
				executionUid: attempt.job.executionUid,
			} satisfies EngineFact,
			...attempt.facts,
		],
		runtime: attempt.runtime,
	} as const;
});

/** Retains intent order; a start, its terminal outcome, or useful delivery claims one pass. */
const dispatchIdleQueueRequestsFx = Effect.fn("dispatchIdleQueueRequestsFx")(function* (
	runtime: RuntimeSchema.Type,
) {
	const handledOwnerItemIds = new Set(runtime.jobs.map((job) => job.ownerItemId));
	const queueSnapshot = runtime.jobQueue;

	let draft = runtime;
	const facts: EngineFact[] = [];
	for (const request of queueSnapshot) {
		if (handledOwnerItemIds.has(request.ownerItemId)) continue;
		const owner = draft.items.find((item) => item.id === request.ownerItemId);
		if (owner?.location.scope === "stack") continue;
		if (
			owner?.schedule?.remainingDurationMs === 0 &&
			owner.item.terminationMode === "kill-switch" &&
			!isLineAdmissionOpenFn({
				owner,
				executionUid: request.executionUid,
			})
		)
			continue;

		const dispatched = yield* dispatchQueueRequestFx(request.id, draft);
		if (
			dispatched.type !== "started" &&
			dispatched.type !== "delivery-scheduled" &&
			dispatched.type !== "material-selected"
		)
			continue;
		handledOwnerItemIds.add(request.ownerItemId);
		draft = dispatched.runtime;
		facts.push(...dispatched.facts);
	}

	return {
		facts,
		runtime: draft,
	} satisfies RuntimeStepResult;
});

/**
 * Advances one canonical fixed simulation step from one shared step-start snapshot.
 *
 * Schedule eligibility is frozen at step start. Queue-only owners then dispatch
 * before job identities and runnable decisions are frozen in stable id order.
 * Later completions may remove those identities but cannot change who earned
 * this step. A completion tied with newly ready material wins; material that was
 * already ready at the boundary blocks its job until expiry can settle. Navigation
 * history settles once after the whole step, before the next replayed step.
 */
export const advanceRuntimeStepFx = Effect.fn("advanceRuntimeStepFx")(function* (
	stepStart: RuntimeSchema.Type,
) {
	const sleepingAtStepStart = new Set(
		stepStart.items.filter((item) => item.location.scope === "stack").map((item) => item.id),
	);
	// Queue admission may trigger terminal work. New scheduled
	// identities earn time only from the next boundary, regardless of that output path.
	const boundaryStart = yield* dispatchIdleQueueRequestsFx(stepStart);
	const deliveryStart = yield* advanceDeliveriesRuntimeFx(boundaryStart.runtime);
	const jobs = sortJobsFn(deliveryStart.runtime.jobs);
	const readyMaterialJobIds = readReadyMaterialJobIdsFn(deliveryStart.runtime);
	const runnableByJobId = yield* resolveJobsStepRunnableFx({
		jobs,
		runtime: deliveryStart.runtime,
	});

	let jobsAdvanced = false;
	// Every frozen runnable decision earns this step before completion changes the draft.
	const advancedJobs = deliveryStart.runtime.jobs.map((job) => {
		if (
			job.remainingMs === 0 ||
			sleepingAtStepStart.has(job.ownerItemId) ||
			runnableByJobId.get(job.id) !== true
		)
			return job;
		jobsAdvanced = true;
		return {
			...job,
			remainingMs: Math.max(0, job.remainingMs - SimulationStepMs),
		};
	});
	let draft = jobsAdvanced
		? {
				...deliveryStart.runtime,
				jobs: advancedJobs,
			}
		: deliveryStart.runtime;
	let jobsById = indexJobsFn(draft.jobs);

	const facts: EngineFact[] = [
		...boundaryStart.facts,
		...deliveryStart.events,
	];
	const completedOwnerItemIds: IdSchema.Type[] = [];
	for (const job of jobs) {
		const liveJob = jobsById.get(job.id);
		if (liveJob === undefined || liveJob.remainingMs !== 0) continue;
		const liveOwner = draft.items.find((item) => item.id === liveJob.ownerItemId);
		if (
			sleepingAtStepStart.has(liveJob.ownerItemId) ||
			liveOwner?.location.scope === "stack" ||
			readyMaterialJobIds.has(liveJob.id)
		)
			continue;
		const completion = yield* attemptJobCompletionFx({
			jobId: liveJob.id,
			runtime: draft,
		});
		if (completion.type === "blocked") continue;
		const completedOwner = yield* readRuntimeItemByIdFx({
			itemId: liveJob.ownerItemId,
			runtime: draft,
		});
		const { origin } = yield* readItemPhysicalContextFx({
			item: completedOwner,
			runtime: draft,
		});
		// A completion may remove or replace other jobs; subsequent IDs see its exact result.
		if (completion.runtime.jobs !== draft.jobs) jobsById = indexJobsFn(completion.runtime.jobs);
		draft = completion.runtime;
		facts.push({
			type: GameEventEnumSchema.enum.JobCompleted,
			space: origin.space,
			jobId: liveJob.id,
			ownerItemId: liveJob.ownerItemId,
			itemUid: completedOwner.item.uid,
			executionUid: liveJob.executionUid,
		});
		facts.push(...completion.facts);
		completedOwnerItemIds.push(liveJob.ownerItemId);
	}

	const scheduled = yield* advanceItemSchedulesFx({
		stepStart,
		runtime: draft,
	});
	draft = scheduled.runtime;
	facts.push(...scheduled.facts);
	if (completedOwnerItemIds.length > 0 || scheduled.dispatched) {
		const dispatched = yield* dispatchIdleQueueRequestsFx(draft);
		draft = dispatched.runtime;
		facts.push(...dispatched.facts);
	}

	const expired = yield* settleTerminalItemsFx(draft);
	draft = expired.runtime;
	facts.push(...expired.facts);
	if (expired.facts.length > 0) {
		const dispatched = yield* dispatchIdleQueueRequestsFx(draft);
		draft = dispatched.runtime;
		facts.push(...dispatched.facts);
	}
	return {
		facts,
		runtime: settleRuntimeNavigationFn({
			previousRuntime: stepStart,
			runtime: {
				...draft,
				time: advanceGameTimeFn(stepStart.time),
				...(draft.atmosphereBySpace === undefined
					? {}
					: {
							atmosphereBySpace: advanceAtmosphereTransitionsFn(
								draft.atmosphereBySpace,
								advanceGameTimeFn(0),
							),
						}),
			},
		}),
	} satisfies RuntimeStepResult;
});
