import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { startLineFx as startProductionLineFx } from "~/production-job/fx/startLineFx";
import { readGameDetailViewFx } from "~/game-view/fx/readGameDetailViewFx";
import { readBoardLineStatusFx } from "~/studio-board/fx/readBoardLineStatusFx";
import {
	createConfigFn,
	target,
	spawnOwnerFx,
	spawnWaterFx,
} from "./materialSelection.test/fixture";

it("projects paid Production work while Interval-only owners expose no work", () => {
	Effect.runSync(
		Effect.gen(function* () {
			yield* spawnOwnerFx();
			const initial = yield* readRuntimeFx();
			const line = initial.items.find(({ id }) => id === "owner")?.item.production?.lines[0];
			if (line === undefined) throw new Error("Expected the owner's authored Line.");
			const intervalOnly: RuntimeSchema.Type = {
				...initial,
				items: initial.items.map((item) =>
					item.id === "owner"
						? {
								...item,
								item: {
									...item.item,
									production: undefined,
									interval: [
										{
											uid: "observe",
											intervalMs: 100,
											type: "sequence",
											outcome: [],
										},
									],
								},
							}
						: item,
				),
			};
			expect(
				yield* readGameDetailViewFx({
					watchId: 1,
					subject: {
						kind: "instance",
						itemId: "owner",
					},
					runtime: intervalOnly,
				}),
			).toMatchObject({
				activeJob: undefined,
				lines: [],
			});
			expect(
				yield* readBoardLineStatusFx({
					ownerItemId: "owner",
					runtime: intervalOnly,
				}),
			).toMatchObject({
				jobs: [],
				lines: [],
			});
			yield* spawnWaterFx("selected");
			yield* startProductionLineFx(target);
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
														runWhile: "condition:nighttime",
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
			const paused = yield* readBoardLineStatusFx({
				ownerItemId: "owner",
				runtime: yield* readRuntimeFx(),
			});
			expect(paused.jobs[0]).toMatchObject({
				status: "paused",
				canContinue: false,
				blockers: [
					{
						type: "availability-unmet",
						conditionUid: "condition:nighttime",
					},
				],
			});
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
														runWhile: undefined,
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
			const detail = yield* readGameDetailViewFx({
				watchId: 2,
				subject: {
					kind: "instance",
					itemId: "owner",
				},
				runtime: yield* readRuntimeFx(),
			});
			expect(
				detail.lines.find((line) => line.productionUid === target.productionUid)?.work,
			).toMatchObject({
				status: "running",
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
				status: "running",
				canContinue: true,
			});
		}).pipe(
			useGameFx({
				config: createConfigFn(1),
			}),
		),
	);
});
