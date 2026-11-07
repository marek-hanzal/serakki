import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import { readItemDetailQueueFx } from "~/item-detail-read/fx/readItemDetailQueueFx";
import { readBoardLineStatusFx } from "~/studio-board/fx/readBoardLineStatusFx";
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
			const line = initial.items.find(({ id }) => id === "owner")?.item.production?.lines[0];
			if (line === undefined) throw new Error("Expected the owner's authored Line.");
			const reactionOnly: RuntimeSchema.Type = {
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
											conditionUid: "condition:daytime",
											type: "roll",
											roll: [
												{
													chance: 0,
													outcome: [
														{
															type: "time",
															time: 0,
														},
													],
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
											production: {
												...item.item.production!,
												lines: item.item.production!.lines.map(
													(production) => ({
														...production,
														available: "condition:nighttime",
													}),
												),
											},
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
											production: {
												...item.item.production!,
												lines: item.item.production!.lines.map(
													(production) => ({
														...production,
														available: undefined,
													}),
												),
											},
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
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const paid = yield* readRuntimeFx();
			expect(paid.items.find((item) => item.id === "selected")).toBeUndefined();
			const status = yield* readBoardLineStatusFx({
				ownerItemId: "owner",
				runtime: paid,
			});
			expect(status.jobs).toHaveLength(1);
			expect(status.jobs[0]).toMatchObject({
				jobId: paid.jobs[0].id,
				canContinue: true,
			});
		}).pipe(
			useGameFx({
				config: createConfigFn(1, 1),
			}),
		),
	);
});
