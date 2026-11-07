import { advanceSpaceSchedulesFx } from "~/space/fx/advanceSpaceSchedulesFx";
import { settleReactionsFx } from "~/reaction/fx/settleReactionsFx";
import type { ReactionWork } from "~/reaction/type/ReactionWork";
import { advanceAtmosphereTransitionsFn } from "~/atmosphere/fn/advanceAtmosphereTransitionsFn";
import { settleRuntimeNavigationFn } from "~/game-runtime/fn/settleRuntimeNavigationFn";
import { readRuntimeItemByIdFx } from "~/game-runtime/fx/readRuntimeItemByIdFx";
import { advanceItemSchedulesFx } from "~/item-schedule/fx/advanceItemSchedulesFx";
import { Effect } from "effect";
import { match } from "ts-pattern";

import { GameEventEnumSchema } from "~/game-event/schema/GameEventEnumSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { EngineFact } from "~/game-event/type/EngineFact";
import { attemptJobCompletionFx } from "~/production-job/fx/attemptJobCompletionFx";
import { attemptQueuedLineStartFx } from "~/production-job/fx/attemptQueuedLineStartFx";
import { resolveJobsStepRunnableFx } from "~/production-job/fx/resolveJobsStepRunnableFx";
import type { JobSchema } from "~/production-job/schema/JobSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import { advanceGameTimeFn } from "~/game-time/fn/advanceGameTimeFn";
import { setRuntimeGameTimeFn } from "~/game-time/fn/setRuntimeGameTimeFn";
import { readRuntimeSpaceItemsFx } from "~/game-runtime/fx/readRuntimeSpaceItemsFx";

interface RuntimeStepResult {
	readonly facts: readonly EngineFact[];
	readonly runtime: RuntimeSchema.Type;
}

const sortJobsFn = (jobs: readonly JobSchema.Type[]) =>
	[
		...jobs,
	].sort((first, second) => first.id.localeCompare(second.id));

const indexJobsFn = (jobs: readonly JobSchema.Type[]) => {
	const jobsById = new Map<IdSchema.Type, JobSchema.Type>();
	for (const job of jobs) {
		if (!jobsById.has(job.id)) jobsById.set(job.id, job);
	}
	return jobsById;
};

/** Completion facts retain the physical origin before the Outcome can remove its owner. */
const completeReadyJobFx = Effect.fnUntraced(function* (
	job: JobSchema.Type,
	runtime: RuntimeSchema.Type,
) {
	const completion = yield* attemptJobCompletionFx({
		jobId: job.id,
		runtime,
	});
	return yield* match(completion)
		.with(
			{
				type: "blocked",
			},
			({ runtime }) =>
				Effect.succeed({
					runtime,
					facts: [],
				} satisfies RuntimeStepResult),
		)
		.with(
			{
				type: "completed",
			},
			(completion) =>
				Effect.gen(function* () {
					const owner = yield* readRuntimeItemByIdFx({
						itemId: job.ownerItemId,
						runtime,
					});
					return {
						runtime: completion.runtime,
						facts: [
							{
								type: GameEventEnumSchema.enum.JobCompleted,
								space: owner.location.space,
								jobId: job.id,
								ownerItemId: job.ownerItemId,
								itemUid: owner.item.uid,
								productionUid: job.productionUid,
							},
							...completion.facts,
						],
					} satisfies RuntimeStepResult;
				}),
		)
		.exhaustive();
});

const dispatchQueueRequestFx = Effect.fnUntraced(function* (
	requestId: IdSchema.Type,
	runtime: RuntimeSchema.Type,
) {
	const attempt = yield* attemptQueuedLineStartFx({
		requestId,
		runtime,
	});
	return yield* match(attempt)
		.with(
			{
				type: "started",
			},
			(attempt) =>
				Effect.gen(function* () {
					// A start may consume the Inventory containing its own producer and provisional Job.
					if (!attempt.runtime.jobs.some((job) => job.id === attempt.job.id))
						return attempt;
					const owner = yield* readRuntimeItemByIdFx({
						itemId: attempt.job.ownerItemId,
						runtime,
					});
					const completion =
						attempt.job.remainingMs === 0
							? yield* completeReadyJobFx(attempt.job, attempt.runtime)
							: {
									runtime: attempt.runtime,
									facts: [],
								};

					return {
						type: "started",
						facts: [
							{
								type: "job:admitted",
								space: owner.location.space,
								jobId: attempt.job.id,
								ownerItemId: attempt.job.ownerItemId,
								itemUid: owner.item.uid,
								productionUid: attempt.job.productionUid,
							} satisfies EngineFact,
							...attempt.facts,
							...completion.facts,
						],
						runtime: completion.runtime,
					} as const;
				}),
		)
		.otherwise((attempt) => Effect.succeed(attempt));
});

/** One ordered pass per step; only a successful start claims its owner for this boundary. */
const dispatchIdleQueueRequestsFx = Effect.fnUntraced(function* (
	runtime: RuntimeSchema.Type,
	spaces?: ReadonlySet<string>,
) {
	if (runtime.jobQueue.length === 0)
		return {
			runtime,
			facts: [],
		} satisfies RuntimeStepResult;
	const handledOwnerItemIds = new Set(runtime.jobs.map((job) => job.ownerItemId));
	const queueSnapshot = runtime.jobQueue;

	let draft = runtime;
	const facts: EngineFact[] = [];
	for (const request of queueSnapshot) {
		if (handledOwnerItemIds.has(request.ownerItemId)) continue;
		if (spaces !== undefined) {
			// Earlier instant work can move this owner across the selected Space boundary.
			const owner = yield* readRuntimeItemByIdFx({
				itemId: request.ownerItemId,
				runtime: draft,
			}).pipe(Effect.catchTag("ItemNotFoundError", () => Effect.succeed(undefined)));
			if (owner === undefined || !spaces.has(owner.location.space)) continue;
		}

		const dispatched = yield* dispatchQueueRequestFx(request.id, draft);
		if (dispatched.type !== "started") continue;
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
 * Only existing work and scheduled identities earn elapsed time.
 * World time earns its quantum first; later explicit assignments win, including
 * assignments equal to step-start time. The clock jump earns no simulation work.
 * Frozen Jobs settle by stable ID, followed by timer reactions and one queue pass.
 * New timed work starts at this boundary; admitted instant work settles here too.
 * Nested Outcomes complete inside their caller's draft, never in a later Tick.
 * Reaction waves observe those results before navigation history settles.
 * Navigation history settles once before the next replayed step.
 */
export const advanceRuntimeStepFx = Effect.fn("advanceRuntimeStepFx")(function* (
	stepStart: RuntimeSchema.Type,
	spaces?: ReadonlySet<string>,
) {
	// Credit belongs to Board membership at step start, before Outcomes move it.
	const stepStartItems =
		spaces === undefined || stepStart.jobs.length === 0
			? undefined
			: yield* readRuntimeSpaceItemsFx(stepStart, spaces);
	const timedOwners =
		stepStartItems === undefined ? undefined : new Set(stepStartItems.map((item) => item.id));
	const workStart = setRuntimeGameTimeFn({
		runtime: stepStart,
		time: advanceGameTimeFn(stepStart.time),
	});
	const jobs = sortJobsFn(
		timedOwners === undefined
			? workStart.jobs
			: workStart.jobs.filter((job) => timedOwners.has(job.ownerItemId)),
	);
	const runnableByJobId = yield* resolveJobsStepRunnableFx({
		jobs,
		runtime: workStart,
	});

	let jobsAdvanced = false;
	// Every frozen runnable decision earns this step before completion changes the draft.
	const advancedJobs = workStart.jobs.map((job) => {
		if (job.remainingMs === 0 || runnableByJobId.get(job.id) !== true) return job;
		jobsAdvanced = true;
		return {
			...job,
			remainingMs: Math.max(0, job.remainingMs - SimulationStepMs),
		};
	});
	let draft = jobsAdvanced
		? {
				...workStart,
				jobs: advancedJobs,
			}
		: workStart;
	let jobsById = indexJobsFn(draft.jobs);

	const facts: EngineFact[] = [];
	for (const job of jobs) {
		if (runnableByJobId.get(job.id) !== true) continue;
		const liveJob = jobsById.get(job.id);
		if (liveJob === undefined || liveJob.remainingMs !== 0) continue;
		const completion = yield* completeReadyJobFx(liveJob, draft);
		// A completion may remove or replace other jobs; subsequent IDs see its exact result.
		if (completion.runtime.jobs !== draft.jobs) jobsById = indexJobsFn(completion.runtime.jobs);
		draft = completion.runtime;
		facts.push(...completion.facts);
	}

	const scheduled = yield* advanceItemSchedulesFx({
		stepStart,
		runtime: draft,
		spaces,
		stepStartItems,
	});
	const spaceScheduled = yield* advanceSpaceSchedulesFx({
		stepStart,
		runtime: scheduled.runtime,
		spaces,
	});
	draft = spaceScheduled.runtime;
	facts.push(...scheduled.facts, ...spaceScheduled.facts);
	const dispatched = yield* dispatchIdleQueueRequestsFx(draft, spaces);
	draft = dispatched.runtime;
	facts.push(...dispatched.facts);

	const reacted = yield* settleReactionsFx(
		{
			...draft,
			...(draft.atmosphereBySpace === undefined
				? {}
				: {
						atmosphereBySpace: advanceAtmosphereTransitionsFn(
							draft.atmosphereBySpace,
							advanceGameTimeFn(0),
							spaces,
						),
					}),
		},
		spaces,
	);
	facts.push(...reacted.facts);
	return {
		facts,
		reactions: {
			evaluations: reacted.evaluations,
			attempts: reacted.attempts,
			waves: reacted.waves,
			rejections: Number(reacted.limited),
		},
		runtime: settleRuntimeNavigationFn({
			previousRuntime: stepStart,
			runtime: reacted.runtime,
		}),
	} satisfies RuntimeStepResult & {
		readonly reactions: ReactionWork;
	};
});
