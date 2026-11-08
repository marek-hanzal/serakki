import { Effect } from "effect";
import { applyCounterChangesFx } from "~/counter/fx/applyCounterChangesFx";
import { expect, it } from "vitest";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import { useGameFx } from "~test/support/useGameFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { startLineFx as startProductionLineFx } from "~/production-job/fx/startLineFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { StateSchema } from "~/game-persistence/schema/StateSchema";

const base = createJobTestConfig();
const config = GameConfigSchema.parse({
	...base,
	counters: [
		{
			uid: "energy",
			title: "Energy",
		},
	],
	items: {
		...base.items,
		forge: {
			...base.items.forge,
			counters: [
				{
					uid: "energy",
					min: 0,
					max: 2,
					initial: 2,
				},
			],
			conditions: [
				{
					uid: "start-energy",
					title: "Enough energy to begin",
					root: {
						type: "counter",
						counterUid: "energy",
						min: 2,
					},
				},
				{
					uid: "tool",
					title: "Nearby tool",
					root: {
						type: "range",
						min: 1,
						query: {
							distance: "close",
							selector: {
								type: "item",
								itemUid: "tool",
							},
						},
					},
				},
			],
			production: {
				lines: [
					{
						uid: "work",
						title: "Work",
						available: "start-energy",
						runWhile: "tool",
						outcome: {
							type: "sequence",
							outcome: [],
						},
						runtimeMs: 0,
						input: [
							{
								type: "materials",
								quantity: 1,
								query: {
									distance: "far",
									selector: {
										type: "item",
										itemUid: "water",
									},
								},
							},
						],
					},
				],
			},
		},
	},
});
const zeroLine = config.items.forge.production!.lines[0];
config.items.forge.production!.lines.push({
	...zeroLine,
	uid: "work-timed",
	runtimeMs: 2000,
});
const boardFn = (x: number, y = 0) => ({
	space: readSpaceInstanceIdFn({
		spaceUid: "home",
	}),
	position: {
		x,
		y,
	},
});
const moveToolFx = (x: number, y = 0) =>
	modifyRuntimeFx((runtime) =>
		Effect.succeed([
			undefined,
			{
				...runtime,
				items: runtime.items.map((item) =>
					item.id === "shared-tool"
						? {
								...item,
								location: boardFn(x, y),
							}
						: item,
				),
			},
		] as const),
	);

it("shares a live Condition tool across paid Jobs and resumes after hydration with the same or a replacement witness", () => {
	Effect.runSync(
		Effect.gen(function* () {
			for (const [id, x] of [
				[
					"owner:a",
					0,
				],
				[
					"owner:b",
					2,
				],
			] as const) {
				yield* spawnItemFx({
					id,
					itemUid: "forge",
					location: boardFn(x),
				});
				yield* spawnItemFx({
					id: `water:${id}`,
					itemUid: "water",
					location: boardFn(x, 1),
				});
			}
			yield* spawnItemFx({
				id: "shared-tool",
				itemUid: "tool",
				location: boardFn(1),
			});
			yield* moveToolFx(4, 1);
			const beforeRefusal = yield* readRuntimeFx();
			expect(
				yield* startProductionLineFx({
					ownerItemId: "owner:a",
					productionUid: "work",
				}).pipe(Effect.flip),
			).toMatchObject({
				_tag: "LineRunUnavailableError",
				reason: "disabled",
			});
			expect(yield* readRuntimeFx()).toEqual(beforeRefusal);
			yield* moveToolFx(1);
			for (const [ownerItemId, productionUid] of [
				[
					"owner:a",
					"work",
				],
				[
					"owner:b",
					"work-timed",
				],
			] as const)
				yield* startProductionLineFx({
					ownerItemId,
					productionUid,
				});
			for (const itemId of [
				"owner:a",
				"owner:b",
			])
				yield* modifyRuntimeFx((runtime) =>
					applyCounterChangesFx({
						runtime,
						outcome: [
							{
								type: "counter",
								itemId,
								itemUid: "forge",
								counterUid: "energy",
								delta: -1,
							},
						],
					}).pipe(
						Effect.map(
							(changed) =>
								[
									undefined,
									changed.runtime,
									changed.effects.flatMap(({ facts }) => facts),
								] as const,
						),
					),
				);
			const started = yield* readRuntimeFx();
			expect(started.jobs).toHaveLength(2);
			expect(started.jobs.map(({ durationMs }) => durationMs)).toEqual([
				0,
				2000,
			]);
			expect(started.jobs.map(({ remainingMs }) => remainingMs)).toEqual([
				0,
				2000,
			]);
			expect(started.items.some(({ item }) => item.uid === "water")).toBe(false);
			expect(started.items.find(({ id }) => id === "shared-tool")?.location).toEqual(
				boardFn(1),
			);
			yield* moveToolFx(4, 1);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 300,
			});
			const paused = yield* readRuntimeFx();
			expect(paused.jobs).toEqual(started.jobs);
			const hydrated = yield* fromStateFx({
				state: StateSchema.parse(
					JSON.parse(
						JSON.stringify(
							fromRuntimeFn({
								runtime: paused,
							}),
						),
					),
				),
			});
			expect(hydrated.jobs).toEqual(started.jobs);
			yield* modifyRuntimeFx(() =>
				Effect.succeed([
					undefined,
					hydrated,
				] as const),
			);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			expect((yield* readRuntimeFx()).jobs).toEqual(started.jobs);
			yield* moveToolFx(1);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			expect((yield* readRuntimeFx()).jobs.map(({ remainingMs }) => remainingMs)).toEqual([
				1900,
			]);
			yield* moveToolFx(4, 1);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			expect((yield* readRuntimeFx()).jobs.map(({ remainingMs }) => remainingMs)).toEqual([
				1900,
			]);
			yield* spawnItemFx({
				id: "replacement-tool",
				itemUid: "tool",
				location: boardFn(1),
			});
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const resumed = yield* readRuntimeFx();
			expect(resumed.jobs.map(({ id }) => id)).toEqual(
				started.jobs
					.filter(({ ownerItemId }) => ownerItemId === "owner:b")
					.map(({ id }) => id),
			);
			expect(resumed.jobs.map(({ remainingMs }) => remainingMs)).toEqual([
				1800,
			]);
			expect(
				resumed.items
					.filter(({ item }) => item.uid === "forge")
					.map(({ counters }) => counters?.energy.value),
			).toEqual([
				1,
				1,
			]);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 1800,
			});
			const completed = yield* readRuntimeFx();
			expect(completed.jobs).toEqual([]);
			expect(completed.items.filter(({ item }) => item.uid === "tool")).toHaveLength(2);
			yield* spawnItemFx({
				id: "next-water",
				itemUid: "water",
				location: boardFn(0, 1),
			});
			const beforeRestart = yield* readRuntimeFx();
			expect(
				yield* startProductionLineFx({
					ownerItemId: "owner:a",
					productionUid: "work",
				}).pipe(Effect.flip),
			).toMatchObject({
				_tag: "LineRunUnavailableError",
				reason: "disabled",
			});
			expect(yield* readRuntimeFx()).toEqual(beforeRestart);
			expect(
				completed.items
					.filter(({ item }) => item.uid === "forge")
					.map(({ counters }) => counters?.energy.value),
			).toEqual([
				1,
				1,
			]);
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});
