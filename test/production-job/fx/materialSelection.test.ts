import { JobTestUids } from "~test/production-job/support/jobTestConfig";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { startLineFx as startProductionLineFx } from "~/production-job/fx/startLineFx";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import {
	createConfigFn,
	MaterialSelectionUids,
	spawnOwnerFx,
	spawnWaterFx,
} from "./materialSelection.test/fixture";

it("consumes the exact complete Board cohort at start and never charges late supply after hydration", () => {
	Effect.runSync(
		Effect.gen(function* () {
			const owner = yield* spawnOwnerFx();
			const target = {
				ownerItemId: owner.id,
				productionUid: MaterialSelectionUids.work,
				inputIndex: 0,
			};
			const selected = yield* spawnWaterFx();
			yield* startProductionLineFx(target);
			const started = yield* readRuntimeFx();
			expect(started.jobs).toHaveLength(1);
			expect(started.jobs[0].remainingMs).toBe(2000);
			expect(started.items.some(({ id }) => id === selected.id)).toBe(false);
			const hydrated = yield* fromStateFx({
				state: StateSchema.parse(
					JSON.parse(
						JSON.stringify(
							fromRuntimeFn({
								runtime: started,
							}),
						),
					),
				),
			});
			yield* modifyRuntimeFx(() =>
				Effect.succeed([
					undefined,
					hydrated,
				] as const),
			);
			const late = yield* spawnWaterFx(4);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 2000,
			});
			const completed = yield* readRuntimeFx();
			expect(completed.jobs).toEqual([]);
			expect(completed.items.find(({ id }) => id === late.id)?.location.position.x).toBe(4);
			yield* startProductionLineFx(target);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			expect((yield* readRuntimeFx()).items.some(({ id }) => id === late.id)).toBe(false);
		}).pipe(
			useGameFx({
				config: createConfigFn(1),
			}),
		),
	);
});

it("leaves an incomplete recipe wholly unclaimed so a competing owner can use its stock", () => {
	Effect.runSync(
		Effect.gen(function* () {
			const owner = yield* spawnOwnerFx();
			const target = {
				ownerItemId: owner.id,
				productionUid: MaterialSelectionUids.work,
				inputIndex: 0,
			};
			const first = yield* spawnWaterFx();
			const before = yield* readRuntimeFx();
			expect(yield* startProductionLineFx(target).pipe(Effect.result)).toMatchObject({
				_tag: "Failure",
				failure: {
					_tag: "LineRunUnavailableError",
				},
			});
			expect(yield* readRuntimeFx()).toBe(before);
			const competitor = yield* spawnItemFx({
				itemUid: JobTestUids.forge,
				spaceUid: JobTestUids.home,
				position: {
					x: 3,
					y: 1,
				},
			});
			yield* startProductionLineFx({
				ownerItemId: competitor.id,
				productionUid: MaterialSelectionUids.small,
			});
			expect((yield* readRuntimeFx()).items.some(({ id }) => id === first.id)).toBe(false);
			const second = yield* spawnWaterFx(1);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			expect((yield* readRuntimeFx()).items.some(({ id }) => id === second.id)).toBe(true);
			yield* spawnWaterFx(2);
			yield* startProductionLineFx(target);
			const started = yield* readRuntimeFx();
			expect(started.jobs.map(({ ownerItemId }) => ownerItemId)).toEqual([
				competitor.id,
				owner.id,
			]);
			expect(started.items.some(({ item }) => item.uid === JobTestUids.water)).toBe(false);
		}).pipe(
			useGameFx({
				config: createConfigFn(2),
			}),
		),
	);
});

it("resolves fresh stock on an explicit retry after previous supply was lost", () => {
	Effect.runSync(
		Effect.gen(function* () {
			const owner = yield* spawnOwnerFx();
			const target = {
				ownerItemId: owner.id,
				productionUid: MaterialSelectionUids.work,
				inputIndex: 0,
			};
			const lost = yield* spawnWaterFx();
			yield* modifyRuntimeFx((runtime) =>
				Effect.succeed([
					undefined,
					{
						...runtime,
						items: runtime.items.filter(({ id }) => id !== lost.id),
					},
				] as const),
			);
			expect(yield* startProductionLineFx(target).pipe(Effect.result)).toMatchObject({
				_tag: "Failure",
				failure: {
					_tag: "LineRunUnavailableError",
				},
			});
			const replacement = yield* spawnWaterFx(4);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			expect((yield* readRuntimeFx()).jobs).toEqual([]);
			yield* startProductionLineFx(target);
			const started = yield* readRuntimeFx();
			expect(started.jobs).toHaveLength(1);
			expect(started.items.some(({ id }) => id === replacement.id)).toBe(false);
		}).pipe(
			useGameFx({
				config: createConfigFn(1),
			}),
		),
	);
});
