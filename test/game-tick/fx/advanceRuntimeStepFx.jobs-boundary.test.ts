import { Effect } from "effect";
import { expect, it, vi } from "vitest";

import { useGameFx } from "~test/support/useGameFx";
import { advanceRuntimeStepFx } from "~/game-tick/fx/advanceRuntimeStepFx";
import type { attemptJobCompletionFx } from "~/production-job/fx/attemptJobCompletionFx";
import {
	JobsTestUids as U,
	config,
	prepareJobsFx,
} from "./advanceRuntimeStepFx.jobs.test/fixtures";

const { completeMock } = vi.hoisted(() => ({
	completeMock:
		vi.fn<
			(props: attemptJobCompletionFx.Props) => Effect.Effect<attemptJobCompletionFx.Result>
		>(),
}));
vi.mock("~/production-job/fx/attemptJobCompletionFx", () => ({
	attemptJobCompletionFx: completeMock,
}));

it("uses fresh jobs after completion mutations, preserves blocked work, and excludes new completion identities", () => {
	const { runtime, issued, created, postponed, blocked, result } = Effect.runSync(
		Effect.gen(function* () {
			const initial = yield* prepareJobsFx(6);
			const issued = initial.jobs;
			const runtime = {
				...initial,
				jobs: issued
					.slice(0, 5)
					.map((job) => ({
						...job,
						remainingMs: 100,
					}))
					.reverse(),
			};
			const created = {
				...issued[5],
				remainingMs: 0,
			};
			const postponed = {
				...issued[2],
				remainingMs: 300,
			};
			const blocked = {
				...issued[3],
				remainingMs: 0,
			};
			let afterFirst = runtime;
			completeMock.mockImplementation(({ jobId, runtime: draft }) =>
				Effect.sync(() => {
					if (jobId === issued[0].id) {
						expect(draft.jobs.map((job) => job.remainingMs)).toEqual([
							0,
							0,
							0,
							0,
							0,
						]);
						afterFirst = {
							...draft,
							jobs: [
								created,
								postponed,
								blocked,
								{
									...issued[4],
									remainingMs: 0,
								},
							],
						};
						return {
							type: "completed",
							runtime: afterFirst,
							facts: [],
							jobAppendStart: undefined,
						};
					}
					expect(draft).toBe(afterFirst);
					if (jobId === issued[3].id)
						return {
							type: "blocked",
							runtime: draft,
						};
					expect(jobId).toBe(issued[4].id);
					return {
						type: "completed",
						jobAppendStart: draft.jobs.length - 1,
						runtime: {
							...draft,
							jobs: draft.jobs.filter((job) => job.id !== jobId),
						},
						facts: [],
					};
				}),
			);
			return {
				runtime,
				issued,
				created,
				postponed,
				blocked,
				result: yield* advanceRuntimeStepFx(runtime),
			};
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);

	expect(completeMock.mock.calls.map(([props]) => props.jobId)).toEqual([
		issued[0].id,
		issued[3].id,
		issued[4].id,
	]);
	expect(result.runtime.jobs).toEqual([
		created,
		postponed,
		blocked,
	]);
	expect(result.runtime.jobs[0]).toBe(created);
	expect(result.runtime.jobs[2]).toBe(blocked);
	expect(result.facts).toEqual(
		[
			0,
			4,
		].map((index) => ({
			type: "job:completed",
			space: runtime.currentSpace,
			jobId: issued[index].id,
			ownerItemId: issued[index].ownerItemId,
			itemUid: U.workshop,
			productionUid: U.build,
		})),
	);
	expect(runtime.jobs.map((job) => job.remainingMs)).toEqual([
		100,
		100,
		100,
		100,
		100,
	]);
});
