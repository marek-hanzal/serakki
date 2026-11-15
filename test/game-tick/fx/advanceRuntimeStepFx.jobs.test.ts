import { Effect } from "effect";
import { expect, it } from "vitest";

import { useGameFx } from "~test/support/useGameFx";
import { advanceRuntimeStepFx } from "~/game-tick/fx/advanceRuntimeStepFx";
import { projectCommittedEngineFactsFn } from "~/game-event/fn/projectCommittedEngineFactsFn";
import {
	JobsTestUids as U,
	config,
	prepareJobsFx,
} from "./advanceRuntimeStepFx.jobs.test/fixtures";

it("advances an immutable multi-job step while preserving owners and job order", () => {
	const { runtime, result } = Effect.runSync(
		Effect.gen(function* () {
			const runtime = yield* prepareJobsFx(3);
			for (const job of runtime.jobs) Object.freeze(job);
			Object.freeze(runtime.jobs);
			for (const item of runtime.items) {
				Object.freeze(item.location);
				Object.freeze(item);
			}
			Object.freeze(runtime.items);
			Object.freeze(runtime);

			return {
				runtime,
				result: yield* advanceRuntimeStepFx(runtime),
			};
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);

	expect(result.runtime.jobs).toEqual(
		runtime.jobs.map((job) => ({
			...job,
			remainingMs: 499900,
		})),
	);
	expect(result.runtime.items).toBe(runtime.items);
	expect(result.facts).toEqual([]);
});

it("completes tied jobs by stable ID without implicitly starting any future work", () => {
	const { runtime, issued, result } = Effect.runSync(
		Effect.gen(function* () {
			const initial = yield* prepareJobsFx(12);
			const issued = initial.jobs;
			const runtime = {
				...initial,
				jobs: issued
					.map((job) => ({
						...job,
						remainingMs: 100,
					}))
					.reverse(),
			};
			return {
				runtime,
				issued,
				result: yield* advanceRuntimeStepFx(runtime),
			};
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);

	expect(result.runtime.jobs).toEqual([]);
	const completed = issued.map((job) => ({
		type: "job:completed",
		space: runtime.currentSpace,
		jobId: job.id,
		ownerItemId: job.ownerItemId,
		itemUid: U.workshop,
		productionUid: U.build,
	}));
	expect(result.facts).toEqual(completed);
	expect(
		projectCommittedEngineFactsFn({
			previousRuntime: runtime,
			runtime: result.runtime,
			facts: result.facts,
		}),
	).toEqual(completed);
	expect(runtime.jobs.map((job) => job.remainingMs)).toEqual(issued.map(() => 100));
});
