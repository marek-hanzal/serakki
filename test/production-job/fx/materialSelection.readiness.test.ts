import { Effect } from "effect";
import { expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import { readItemDetailQueueFx } from "~/item-detail-read/fx/readItemDetailQueueFx";
import { readBoardLineStatusFx } from "~/studio-board/fx/readBoardLineStatusFx";
import { checkRuntimeFx } from "~/game-runtime/fx/checkRuntimeFx";
import { formatBoardLineStatusFn } from "~/studio-board/fn/formatBoardLineStatusFn";
import {
	createConfigFn,
	target,
	spawnOwnerFx,
	spawnWaterFx,
} from "./materialSelection.test/fixture";

it("projects Production queue readiness while Reaction-only owners expose no work", () => {
	Effect.runSync(
		Effect.gen(function* () {
			yield* spawnOwnerFx();
			const initial = yield* readRuntimeFx();
			const lineUid = initial.items.find(({ id }) => id === "owner")?.item.lines[0]?.uid;
			if (lineUid === undefined) throw new Error("Expected the owner's authored Line.");
			const reactionOnly = {
				...initial,
				items: initial.items.map((item) =>
					item.id === "owner"
						? {
								...item,
								item: {
									...item.item,
									production: undefined,
									reactions: [
										{
											uid: "observe",
											title: "Observe",
											conditionUid: "condition:always",
											lines: [
												{
													lineUid,
													weight: 1,
												},
											],
										},
									],
								},
								reactions: {
									observe: {
										status: "armed" as const,
										sequence: 0,
									},
								},
								reactionSequence: 0,
							}
						: item,
				),
			};
			expect(
				yield* readItemDetailQueueFx({
					itemId: "owner",
					runtime: reactionOnly,
				}),
			).toEqual({
				kind: "unavailable",
			});
			expect(
				yield* readBoardLineStatusFx({
					ownerItemId: "owner",
					runtime: reactionOnly,
				}),
			).toMatchObject({
				defaultProductionUid: null,
				queue: null,
				jobs: [],
				requests: [],
				lines: [],
			});
			yield* spawnWaterFx("selected");
			yield* enqueueLineFx(target);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			yield* modifyRuntimeFx((runtime) =>
				Effect.succeed([
					undefined,
					{
						...runtime,
						items: runtime.items.map((item) =>
							item.id === "owner"
								? {
										...item,
										item: {
											...item.item,
											lines: item.item.lines.map((line) => ({
												...line,
												enable: "condition:never",
											})),
										},
									}
								: item,
						),
					},
				] as const),
			);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 600,
			});
			yield* modifyRuntimeFx((runtime) =>
				Effect.succeed([
					undefined,
					{
						...runtime,
						items: runtime.items.map((item) =>
							item.id === "owner"
								? {
										...item,
										item: {
											...item.item,
											lines: item.item.lines.map((line) => ({
												...line,
												enable: "condition:always",
											})),
										},
									}
								: item,
						),
					},
				] as const),
			);
			const queue = yield* readItemDetailQueueFx({
				itemId: "owner",
				runtime: yield* readRuntimeFx(),
			});
			expect(queue).toMatchObject({
				kind: "available",
				request: [
					{
						status: "inputs-ready",
					},
				],
			});
		}).pipe(
			useGameFx({
				config: createConfigFn(
					{
						min: 0,
					},
					"consume",
					1,
				),
			}),
		),
	);
});

it("reports accepted Jobs after their owner's entire Production capability is removed", () => {
	Effect.runSync(
		Effect.gen(function* () {
			yield* spawnOwnerFx();
			yield* enqueueLineFx(target);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const before = yield* readRuntimeFx();
			const job = before.jobs[0];
			if (job === undefined) throw new Error("Expected an accepted Job.");
			const runtime = {
				...before,
				items: before.items.map((item) =>
					item.id === "owner"
						? {
								...item,
								item: {
									...item.item,
									production: undefined,
								},
							}
						: item,
				),
			};
			expect(
				(yield* checkRuntimeFx({
					runtime,
				})).issues,
			).toEqual([]);
			const status = yield* readBoardLineStatusFx({
				ownerItemId: "owner",
				runtime,
			});
			expect(status).toMatchObject({
				defaultProductionUid: null,
				queue: null,
				requests: [],
				lines: [],
				jobs: [
					{
						jobId: job.id,
						executionUid: job.executionUid,
						lineTitle: "Run",
						durationMs: 2000,
						remainingMs: job.remainingMs,
						status: "running",
						canContinue: true,
						blockers: [],
						materials: {
							consumed: 0,
							reserved: 0,
						},
					},
				],
			});
			const text = formatBoardLineStatusFn(status);
			expect(text).toContain("No manual production lines.");
			expect(text).toContain(`Job ${job.id}; owner: owner; line: Run [${job.executionUid}]`);
			expect(text).toContain(`work remaining: ${job.remainingMs} ms`);
			expect(text).not.toContain("Queue: ");
		}).pipe(
			useGameFx({
				config: createConfigFn(
					{
						min: 0,
					},
					"consume",
					1,
				),
			}),
		),
	);
});
