import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import { attemptJobCompletionFx } from "~/production-job/fx/attemptJobCompletionFx";
import type { JobSchema } from "~/production-job/schema/JobSchema";
import { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { startLineFx } from "~test/production-job/support/startLineTestFx";
import { JobTestUids as U } from "~test/production-job/support/jobTestConfig";
import {
	RandomCompletionTestUids as B,
	createRandomCompletionConfig,
	prepareRandomCompletionRuntimeFx,
	projectRandomCompletionItems,
} from "~test/production-job/support/randomCompletionTestRuntime";
import { completeJobRuntimeForTestFx } from "~test/production-job/support/completeJobRuntimeForTestFx";

const prepareFn = () =>
	Effect.runSync(
		Effect.gen(function* () {
			const prepared = yield* prepareRandomCompletionRuntimeFx();
			const checkpoint = yield* (yield* RuntimeStoreFx).readCheckpoint;
			return {
				job: prepared.job,
				free: CheckpointSchema.parse({
					...checkpoint,
					state: fromRuntimeFn({
						runtime: prepared.freeRuntime,
					}),
				}),
				full: CheckpointSchema.parse({
					...checkpoint,
					state: fromRuntimeFn({
						runtime: prepared.fullRuntime,
					}),
				}),
			};
		}).pipe(
			useGameFx({
				config: createRandomCompletionConfig(),
			}),
		),
	);

const completeFx = (jobId: number) =>
	modifyRuntimeFx((runtime) =>
		completeJobRuntimeForTestFx({
			jobId,
			runtime,
		}).pipe(
			Effect.map(
				(completed) =>
					[
						completed,
						completed,
						[],
					] as const,
			),
		),
	);

describe("job completion transition", () => {
	it("replays full checkpoints while rejected writes rewind RNG and accepted blocked children consume it", () => {
		const initial = prepareFn();
		const completeFn = () =>
			Effect.runSync(
				Effect.gen(function* () {
					const completed = yield* completeFx(initial.job.id);
					return {
						items: projectRandomCompletionItems(completed),
						checkpoint: yield* (yield* RuntimeStoreFx).readCheckpoint,
					};
				}).pipe(
					useGameFx({
						config: createRandomCompletionConfig(),
						checkpoint: initial.free,
					}),
				),
			);
		const immediate = completeFn();
		const rejectThenRetryFn = () =>
			Effect.runSync(
				Effect.gen(function* () {
					const store = yield* RuntimeStoreFx;
					const before = yield* store.readCheckpoint;
					const attempt = yield* modifyRuntimeFx((runtime) =>
						completeJobRuntimeForTestFx({
							jobId: initial.job.id,
							runtime,
						}).pipe(Effect.andThen(Effect.fail("completion rejected"))),
					).pipe(Effect.result);
					const rejected = yield* store.readCheckpoint;
					expect(attempt).toMatchObject({
						_tag: "Failure",
						failure: "completion rejected",
					});
					expect(rejected.state).toEqual(before.state);
					expect(rejected.sequence).toBe(before.sequence);
					expect(rejected.random).toEqual(before.random);
					expect(rejected.identityCursor).toBeGreaterThan(before.identityCursor);
					const completed = yield* completeFx(initial.job.id);
					return {
						rejected,
						items: projectRandomCompletionItems(completed),
						checkpoint: yield* store.readCheckpoint,
					};
				}).pipe(
					useGameFx({
						config: createRandomCompletionConfig(),
						checkpoint: initial.free,
					}),
				),
			);
		const rejected = rejectThenRetryFn();
		expect(immediate.items).not.toEqual([]);
		expect(rejected.items).toEqual(immediate.items);
		expect(rejectThenRetryFn()).toEqual(rejected);
		expect(completeFn()).toEqual(immediate);
		const blockedThenRetryFn = () =>
			Effect.runSync(
				Effect.gen(function* () {
					const store = yield* RuntimeStoreFx;
					const before = yield* store.readCheckpoint;
					const blocked = yield* modifyRuntimeFx((runtime) =>
						attemptJobCompletionFx({
							jobId: initial.job.id,
							runtime,
						}).pipe(
							Effect.map(
								(attempt) =>
									[
										attempt,
										attempt.runtime,
										[],
									] as const,
							),
						),
					);
					const afterBlocked = yield* store.readCheckpoint;
					expect(blocked.type).toBe("blocked");
					expect(afterBlocked.state).toEqual(before.state);
					expect(afterBlocked.state.jobs).toEqual([
						initial.job,
					]);
					expect(afterBlocked.random).not.toEqual(before.random);
					// Random-placement capacity is checked before issuing any candidate Item IDs.
					expect(afterBlocked.identityCursor).toBe(before.identityCursor);
					yield* modifyRuntimeFx((runtime) =>
						Effect.succeed([
							undefined,
							{
								...runtime,
								items: runtime.items.filter((item) => item.item.uid !== B.blocker),
							},
							[],
						] as const),
					);
					const completed = yield* completeFx(initial.job.id);
					return {
						blocked: afterBlocked,
						items: projectRandomCompletionItems(completed),
						checkpoint: yield* store.readCheckpoint,
					};
				}).pipe(
					useGameFx({
						config: createRandomCompletionConfig(),
						checkpoint: initial.full,
					}),
				),
			);
		const blocked = blockedThenRetryFn();
		expect(blocked.items).not.toEqual([]);
		expect(blockedThenRetryFn()).toEqual(blocked);
	});

	it("rejects an absent stale job before producing outcome", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				const prepared = yield* prepareRandomCompletionRuntimeFx();
				return yield* Effect.result(
					completeJobRuntimeForTestFx({
						jobId: prepared.job.id,
						runtime: {
							...prepared.freeRuntime,
							jobs: [],
						},
					}),
				);
			}).pipe(
				useGameFx({
					config: createRandomCompletionConfig(),
				}),
			),
		);

		expect(result).toMatchObject({
			_tag: "Failure",
			failure: {
				_tag: "JobNotFoundError",
			},
		});
	});

	it("rejects a live running job at the completion boundary", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				const prepared = yield* prepareRandomCompletionRuntimeFx();
				const runningJob = {
					...prepared.job,
					remainingMs: 200,
				} satisfies JobSchema.Type;
				return yield* Effect.result(
					attemptJobCompletionFx({
						jobId: runningJob.id,
						runtime: {
							...prepared.freeRuntime,
							jobs: [
								runningJob,
							],
						},
					}),
				);
			}).pipe(
				useGameFx({
					config: createRandomCompletionConfig(),
				}),
			),
		);

		expect(result).toMatchObject({
			_tag: "Failure",
			failure: {
				_tag: "JobNotReadyError",
				remainingMs: 200,
			},
		});
	});

	it("continues one shared stream across issued Jobs and replays the same complete checkpoint without per-Job seeds", () => {
		const initial = prepareFn();
		const runFn = () =>
			Effect.runSync(
				Effect.gen(function* () {
					const store = yield* RuntimeStoreFx;
					const firstJob = (yield* readRuntimeFx()).jobs[0]!;
					expect(firstJob.id).toBe(initial.job.id);
					const first = yield* completeFx(firstJob.id);
					const afterFirst = yield* store.readCheckpoint;
					expect(afterFirst.random).not.toEqual(initial.free.random);
					yield* modifyRuntimeFx((runtime) =>
						Effect.succeed([
							undefined,
							{
								...runtime,
								items: runtime.items.filter(
									(item) =>
										item.item.uid !== B.outputA && item.item.uid !== B.outputB,
								),
							},
							[],
						] as const),
					);
					yield* startLineFx({
						ownerItemId: firstJob.ownerItemId,
						productionUid: U.line,
					});
					const secondJob = (yield* readRuntimeFx()).jobs[0]!;
					expect(secondJob.id).not.toBe(firstJob.id);
					expect(secondJob.ownerItemId).toBe(firstJob.ownerItemId);
					yield* modifyRuntimeFx((runtime) =>
						Effect.succeed([
							undefined,
							{
								...runtime,
								jobs: runtime.jobs.map((job) =>
									job.id === secondJob.id
										? {
												...job,
												remainingMs: 0,
											}
										: job,
								),
							},
							[],
						] as const),
					);
					const beforeSecond = yield* store.readCheckpoint;
					expect(beforeSecond.random).toEqual(afterFirst.random);
					const second = yield* completeFx(secondJob.id);
					const checkpoint = yield* store.readCheckpoint;
					expect(checkpoint.random).not.toEqual(beforeSecond.random);
					expect(checkpoint.state.jobs).toEqual([]);
					const firstItems = projectRandomCompletionItems(first);
					const secondItems = projectRandomCompletionItems(second);
					expect(firstItems).not.toEqual([]);
					expect(secondItems).not.toEqual([]);
					return {
						jobIds: [
							firstJob.id,
							secondJob.id,
						],
						firstItems,
						secondItems,
						afterFirst,
						beforeSecond,
						checkpoint,
					};
				}).pipe(
					useGameFx({
						config: createRandomCompletionConfig(),
						checkpoint: initial.free,
					}),
				),
			);
		expect(runFn()).toEqual(runFn());
	});
});
