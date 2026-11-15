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
	MaterialSelectionUids,
	spawnOwnerFx,
	spawnWaterFx,
} from "./materialSelection.test/fixture";

it("projects paid Production work while Interval-only owners expose no work", () => {
	Effect.runSync(
		Effect.gen(function* () {
			const owner = yield* spawnOwnerFx();
			const target = {
				ownerItemId: owner.id,
				productionUid: MaterialSelectionUids.work,
				inputIndex: 0,
			};
			const initial = yield* readRuntimeFx();
			const line = initial.items.find(({ id }) => id === owner.id)?.item.production?.lines[0];
			if (line === undefined) throw new Error("Expected the owner's authored Line.");
			const intervalOnly: RuntimeSchema.Type = {
				...initial,
				items: initial.items.map((item) =>
					item.id === owner.id
						? {
								...item,
								item: {
									...item.item,
									production: undefined,
									interval: [
										{
											uid: MaterialSelectionUids.observe,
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
						itemId: owner.id,
					},
					runtime: intervalOnly,
				}),
			).toMatchObject({
				activeJob: undefined,
				lines: [],
			});
			expect(
				yield* readBoardLineStatusFx({
					ownerItemId: owner.id,
					runtime: intervalOnly,
				}),
			).toMatchObject({
				jobs: [],
				lines: [],
			});
			const selected = yield* spawnWaterFx();
			yield* startProductionLineFx(target);
			yield* modifyRuntimeFx((runtime) =>
				Effect.succeed([
					undefined,
					{
						...runtime,
						items: runtime.items.map((item) =>
							item.id === owner.id
								? {
										...item,
										item: {
											...item.item,
											production: {
												...item.item.production!,
												lines: item.item.production!.lines.map(
													(production) => ({
														...production,
														runWhile: MaterialSelectionUids.nighttime,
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
				ownerItemId: owner.id,
				runtime: yield* readRuntimeFx(),
			});
			expect(paused.jobs[0]).toMatchObject({
				status: "paused",
				canContinue: false,
				blockers: [
					{
						type: "availability-unmet",
						conditionUid: MaterialSelectionUids.nighttime,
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
							item.id === owner.id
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
					itemId: owner.id,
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
			expect(paid.items.find((item) => item.id === selected.id)).toBeUndefined();
			const status = yield* readBoardLineStatusFx({
				ownerItemId: owner.id,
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
