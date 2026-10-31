import { readLineExecutionUidFn } from "~/line-execution/fn/readLineExecutionUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { expect, it, vi } from "vitest";

import { useGameFx } from "~test/support/useGameFx";
import { advanceRuntimeStepFx } from "~/game-tick/fx/advanceRuntimeStepFx";
import type { attemptJobCompletionFx } from "~/line-execution/fx/attemptJobCompletionFx";
import { PlacementUnavailableError } from "~/item-placement/error/PlacementUnavailableError";
import { config, jobFn, runtimeFn } from "./advanceRuntimeStepFx.jobs.test/fixtures";

const { completeMock } = vi.hoisted(() => ({
	completeMock:
		vi.fn<
			(props: attemptJobCompletionFx.Props) => Effect.Effect<attemptJobCompletionFx.Result>
		>(),
}));
vi.mock("~/line-execution/fx/attemptJobCompletionFx", () => ({
	attemptJobCompletionFx: completeMock,
}));

it("uses fresh jobs after completion mutations, preserves blocked work, and excludes new completion identities", () => {
	const runtime = runtimeFn(6);
	runtime.jobs = runtime.jobs
		.slice(0, 5)
		.map((job) => ({
			...job,
			remainingMs: 100,
		}))
		.reverse();
	const created = {
		...jobFn(5, 0),
		id: "created",
	};
	const postponed = jobFn(2, 300);
	const blocked = jobFn(3, 0);
	const error = new PlacementUnavailableError({
		itemUid: "workshop",
		placement: "drop",
		quantity: 1,
		remainingQuantity: 1,
		reason: "board:full",
	});
	let afterFirst = runtime;
	completeMock.mockImplementation(({ jobId, runtime: draft }) =>
		Effect.sync(() => {
			if (jobId === "job:0") {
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
						jobFn(4, 0),
					],
				};
				return {
					type: "completed",
					runtime: afterFirst,
					facts: [],
				};
			}
			expect(draft).toBe(afterFirst);
			if (jobId === "job:3")
				return {
					type: "blocked",
					runtime: draft,
					error,
				};
			expect(jobId).toBe("job:4");
			return {
				type: "completed",
				runtime: {
					...draft,
					jobs: draft.jobs.filter((job) => job.id !== jobId),
				},
				facts: [],
			};
		}),
	);
	const result = Effect.runSync(
		advanceRuntimeStepFx(runtime).pipe(
			useGameFx({
				config,
			}),
		),
	);
	expect(completeMock.mock.calls.map(([props]) => props.jobId)).toEqual([
		"job:0",
		"job:3",
		"job:4",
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
			space: readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
			jobId: `job:${index}`,
			ownerItemId: `owner:${index}`,
			itemUid: "workshop",
			executionUid: readLineExecutionUidFn({
				type: "production",
				uid: "line:workshop:build",
			}),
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
