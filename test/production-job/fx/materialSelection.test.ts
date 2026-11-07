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
	target,
	spawnOwnerFx,
	spawnWaterFx,
} from "./materialSelection.test/fixture";

it("consumes the exact complete Board cohort at start and never charges late supply after hydration", () => {
	Effect.runSync(
		Effect.gen(function* () {
			yield* spawnOwnerFx();
			yield* spawnWaterFx("selected");
			yield* startProductionLineFx(target);
			const started = yield* readRuntimeFx();
			expect(started.jobs).toHaveLength(1);
			expect(started.jobs[0].remainingMs).toBe(2000);
			expect(started.items.some(({ id }) => id === "selected")).toBe(false);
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
			yield* spawnWaterFx("late", 4);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 2000,
			});
			const completed = yield* readRuntimeFx();
			expect(completed.jobs).toEqual([]);
			expect(completed.items.find(({ id }) => id === "late")?.location.position.x).toBe(4);
			yield* startProductionLineFx(target);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			expect((yield* readRuntimeFx()).items.some(({ id }) => id === "late")).toBe(false);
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
			yield* spawnOwnerFx();
			yield* spawnWaterFx("first");
			const before = yield* readRuntimeFx();
			expect(yield* startProductionLineFx(target).pipe(Effect.result)).toMatchObject({
				_tag: "Failure",
				failure: {
					_tag: "LineRunUnavailableError",
				},
			});
			expect(yield* readRuntimeFx()).toBe(before);
			yield* spawnItemFx({
				id: "competitor",
				itemUid: "forge",
				location: {
					...before.items[0].location,
					position: {
						x: 3,
						y: 1,
					},
				},
			});
			yield* startProductionLineFx({
				ownerItemId: "competitor",
				productionUid: "small",
			});
			expect((yield* readRuntimeFx()).items.some(({ id }) => id === "first")).toBe(false);
			yield* spawnWaterFx("second", 1);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			expect((yield* readRuntimeFx()).items.some(({ id }) => id === "second")).toBe(true);
			yield* spawnWaterFx("third", 2);
			yield* startProductionLineFx(target);
			const started = yield* readRuntimeFx();
			expect(started.jobs.map(({ ownerItemId }) => ownerItemId)).toEqual([
				"competitor",
				"owner",
			]);
			expect(started.items.some(({ item }) => item.uid === "water")).toBe(false);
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
			yield* spawnOwnerFx();
			yield* spawnWaterFx("lost");
			yield* modifyRuntimeFx((runtime) =>
				Effect.succeed([
					undefined,
					{
						...runtime,
						items: runtime.items.filter(({ id }) => id !== "lost"),
					},
				] as const),
			);
			expect(yield* startProductionLineFx(target).pipe(Effect.result)).toMatchObject({
				_tag: "Failure",
				failure: {
					_tag: "LineRunUnavailableError",
				},
			});
			yield* spawnWaterFx("replacement", 4);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			expect((yield* readRuntimeFx()).jobs).toEqual([]);
			yield* startProductionLineFx(target);
			const started = yield* readRuntimeFx();
			expect(started.jobs).toHaveLength(1);
			expect(started.items.some(({ id }) => id === "replacement")).toBe(false);
		}).pipe(
			useGameFx({
				config: createConfigFn(1),
			}),
		),
	);
});
