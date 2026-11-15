import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import { Effect } from "effect";
import { applyCounterChangesFx } from "~/counter/fx/applyCounterChangesFx";
import { expect, it } from "vitest";
import { createJobTestConfig, JobTestUids } from "~test/production-job/support/jobTestConfig";
import { useGameFx } from "~test/support/useGameFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { startLineFx as startProductionLineFx } from "~/production-job/fx/startLineFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { StateSchema } from "~/game-persistence/schema/StateSchema";

const Uids = {
	energy: 701,
	startEnergy: 1101,
	toolCondition: 1102,
	work: 201,
	timed: 202,
} as const;

const base = createJobTestConfig();
const config = GameConfigSchema.parse({
	...base,
	counters: [
		{
			uid: Uids.energy,
			title: "Energy",
		},
	],
	items: {
		...base.items,
		[JobTestUids.forge]: {
			...base.items[JobTestUids.forge],
			counters: [
				{
					uid: Uids.energy,
					min: 0,
					max: 2,
					initial: 2,
				},
			],
			conditions: [
				{
					uid: Uids.startEnergy,
					title: "Enough energy to begin",
					root: {
						type: "counter",
						counterUid: Uids.energy,
						min: 2,
					},
				},
				{
					uid: Uids.toolCondition,
					title: "Nearby tool",
					root: {
						type: "range",
						min: 1,
						query: {
							distance: "close",
							selector: {
								type: "item",
								itemUid: JobTestUids.tool,
							},
						},
					},
				},
			],
			production: {
				lines: [
					{
						uid: Uids.work,
						title: "Work",
						available: Uids.startEnergy,
						runWhile: Uids.toolCondition,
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
										itemUid: JobTestUids.water,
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
const zeroLine = config.items[JobTestUids.forge].production!.lines[0];
config.items[JobTestUids.forge].production!.lines.push({
	...zeroLine,
	uid: Uids.timed,
	runtimeMs: 2000,
});
const boardFn = (space: number, x: number, y = 0) => ({
	space,
	position: {
		x,
		y,
	},
});
const moveToolFx = (toolId: number, x: number, y = 0) =>
	modifyRuntimeFx((runtime) =>
		Effect.succeed([
			undefined,
			{
				...runtime,
				items: runtime.items.map((item) =>
					item.id === toolId
						? {
								...item,
								location: boardFn(item.location.space, x, y),
							}
						: item,
				),
			},
		] as const),
	);

it("shares a live Condition tool across paid Jobs and resumes after hydration with the same or a replacement witness", () => {
	Effect.runSync(
		Effect.gen(function* () {
			const owners: RuntimeItemSchema.Type[] = [];
			for (const x of [
				0,
				2,
			]) {
				owners.push(
					yield* spawnItemFx({
						itemUid: JobTestUids.forge,
						spaceUid: JobTestUids.home,
						position: {
							x,
							y: 0,
						},
					}),
				);
				yield* spawnItemFx({
					itemUid: JobTestUids.water,
					spaceUid: JobTestUids.home,
					position: {
						x,
						y: 1,
					},
				});
			}
			const [ownerA, ownerB] = owners;
			if (ownerA === undefined || ownerB === undefined)
				throw new Error("Expected both admitted owners.");
			const tool = yield* spawnItemFx({
				itemUid: JobTestUids.tool,
				spaceUid: JobTestUids.home,
				position: {
					x: 1,
					y: 0,
				},
			});
			yield* moveToolFx(tool.id, 4, 1);
			const beforeRefusal = yield* readRuntimeFx();
			expect(
				yield* startProductionLineFx({
					ownerItemId: ownerA.id,
					productionUid: Uids.work,
				}).pipe(Effect.flip),
			).toMatchObject({
				_tag: "LineRunUnavailableError",
				reason: "disabled",
			});
			expect(yield* readRuntimeFx()).toEqual(beforeRefusal);
			yield* moveToolFx(tool.id, 1);
			for (const [ownerItemId, productionUid] of [
				[
					ownerA.id,
					Uids.work,
				],
				[
					ownerB.id,
					Uids.timed,
				],
			] as const)
				yield* startProductionLineFx({
					ownerItemId,
					productionUid,
				});
			for (const itemId of [
				ownerA.id,
				ownerB.id,
			])
				yield* modifyRuntimeFx((runtime) =>
					applyCounterChangesFx({
						runtime,
						outcome: [
							{
								type: "counter",
								itemId,
								itemUid: JobTestUids.forge,
								counterUid: Uids.energy,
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
			expect(started.items.some(({ item }) => item.uid === JobTestUids.water)).toBe(false);
			expect(started.items.find(({ id }) => id === tool.id)?.location).toEqual(
				boardFn(tool.location.space, 1),
			);
			yield* moveToolFx(tool.id, 4, 1);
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
			yield* moveToolFx(tool.id, 1);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			expect((yield* readRuntimeFx()).jobs.map(({ remainingMs }) => remainingMs)).toEqual([
				1900,
			]);
			yield* moveToolFx(tool.id, 4, 1);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			expect((yield* readRuntimeFx()).jobs.map(({ remainingMs }) => remainingMs)).toEqual([
				1900,
			]);
			yield* spawnItemFx({
				itemUid: JobTestUids.tool,
				spaceUid: JobTestUids.home,
				position: {
					x: 1,
					y: 0,
				},
			});
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const resumed = yield* readRuntimeFx();
			expect(resumed.jobs.map(({ id }) => id)).toEqual(
				started.jobs
					.filter(({ ownerItemId }) => ownerItemId === ownerB.id)
					.map(({ id }) => id),
			);
			expect(resumed.jobs.map(({ remainingMs }) => remainingMs)).toEqual([
				1800,
			]);
			expect(
				resumed.items
					.filter(({ item }) => item.uid === JobTestUids.forge)
					.map(({ counters }) => counters?.[Uids.energy].value),
			).toEqual([
				1,
				1,
			]);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 1800,
			});
			const completed = yield* readRuntimeFx();
			expect(completed.jobs).toEqual([]);
			expect(
				completed.items.filter(({ item }) => item.uid === JobTestUids.tool),
			).toHaveLength(2);
			yield* spawnItemFx({
				itemUid: JobTestUids.water,
				spaceUid: JobTestUids.home,
				position: {
					x: 0,
					y: 1,
				},
			});
			const beforeRestart = yield* readRuntimeFx();
			expect(
				yield* startProductionLineFx({
					ownerItemId: ownerA.id,
					productionUid: Uids.work,
				}).pipe(Effect.flip),
			).toMatchObject({
				_tag: "LineRunUnavailableError",
				reason: "disabled",
			});
			expect(yield* readRuntimeFx()).toEqual(beforeRestart);
			expect(
				completed.items
					.filter(({ item }) => item.uid === JobTestUids.forge)
					.map(({ counters }) => counters?.[Uids.energy].value),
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
