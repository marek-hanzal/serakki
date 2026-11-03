import { Effect } from "effect";
import { expect, it } from "vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { BackgroundSimulationWindowMs } from "~/game-tick/constant/BackgroundSimulationWindowMs";
import { replayRuntimeStepsFx } from "~/game-tick/fx/replayRuntimeStepsFx";
import { selectSimulationSpacesFn } from "~/game-tick/fn/selectSimulationSpacesFn";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import {
	constantConditions,
	constantLineConditions,
} from "~test/condition/support/constantConditions";
import { startLineFx } from "~test/production-job/support/startLineTestFx";
import { boardLocation, multiSpaceTestConfig } from "~test/space/support/multiSpaceTestConfig";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";

const home = readSpaceInstanceIdFn({
	spaceUid: "home",
});
const remote = readSpaceInstanceIdFn({
	spaceUid: "room-2",
});
const config = GameConfigSchema.parse({
	...multiSpaceTestConfig,
	items: {
		...multiSpaceTestConfig.items,
		worker: {
			...multiSpaceTestConfig.items.worker,
			lines: [
				{
					uid: "line:worker:run",
					title: "Work",
					...constantLineConditions,
					input: [],
				},
			],
			production: {
				maxQueueSize: 1,
				lines: [
					{
						...multiSpaceTestConfig.items.worker.production?.lines[0],
						runtimeMs: 100_000,
					},
				],
			},
			interval: {
				intervalMs: 100,
				lines: [],
			},
			lifetime: {
				durationMs: 100_000,
				lines: [],
			},
			reactions: [
				{
					uid: "watch",
					title: "Watch",
					conditionUid: "condition:always",
					lines: [
						{
							lineUid: "line:worker:run",
							weight: 1,
						},
					],
				},
			],
			counters: [
				{
					uid: "energy",
					title: "Energy",
					min: 0,
					max: 10,
					initial: 10,
					influences: [
						{
							uid: "cap",
							title: "Cap",
							conditionUid: "condition:always",
							modifier: {
								type: "counter-adjustment",
								bound: "max",
								adjust: -5,
							},
						},
					],
				},
			],
		},
	},
	spaces: multiSpaceTestConfig.spaces.map((space) =>
		space.uid !== "room-2"
			? space
			: {
					...space,
					...constantConditions,
					lines: [
						{
							uid: "space:noop",
							title: "Watch",
							...constantLineConditions,
							input: [],
						},
					],
					interval: {
						intervalMs: 100,
						lines: [],
					},
					lifetime: {
						durationMs: 100_000,
						lines: [],
					},
					reactions: [
						{
							uid: "watch",
							title: "Watch",
							conditionUid: "condition:always",
							lines: [
								{
									lineUid: "space:noop",
									weight: 1,
								},
							],
						},
					],
				},
	),
});

const setupFx = Effect.gen(function* () {
	for (const space of [
		home,
		remote,
	]) {
		const owner = yield* spawnItemFx({
			id: space,
			itemUid: "worker",
			location: boardLocation(space, 0),
		});
		yield* startLineFx({
			ownerItemId: owner.id,
			executionUid: readItemLineUseUidFn({
				type: "production",
				uid: "line:worker:run",
			}),
		});
	}
	return yield* readRuntimeFx();
});

// A sleeping room must not earn current-room speed in a hidden phase, or be credited twice in its slot.
it("credits every background owner once per rotation and the current room exactly once per step", () =>
	Effect.runSync(
		Effect.gen(function* () {
			const seed = yield* setupFx;
			const slots = Math.ceil(BackgroundSimulationWindowMs / 100);
			const sleepingCursor = Array.from(
				{
					length: slots,
				},
				(_, cursor) => cursor,
			).find(
				(cursor) =>
					!selectSimulationSpacesFn({
						...seed,
						spaceSimulationCursor: cursor,
					}).spaces.has(remote),
			);
			expect(sleepingCursor).toBeDefined();
			const sleeping = (yield* replayRuntimeStepsFx({
				runtime: {
					...seed,
					spaceSimulationCursor: sleepingCursor,
				},
				elapsedMs: 100,
			})).runtime;
			expect(sleeping.items.find((item) => item.id === remote)?.reactions?.watch.status).toBe(
				"armed",
			);
			expect(sleeping.items.find((item) => item.id === remote)?.counters?.energy).toEqual({
				min: 0,
				max: 10,
				value: 10,
			});
			expect(sleeping.spaceExecutionByInstance?.[remote]).toEqual(
				seed.spaceExecutionByInstance?.[remote],
			);
			const { runtime } = yield* replayRuntimeStepsFx({
				runtime: seed,
				elapsedMs: BackgroundSimulationWindowMs,
			});
			const steps = Math.ceil(BackgroundSimulationWindowMs / 100);
			for (const [space, visits] of [
				[
					home,
					steps,
				],
				[
					remote,
					1,
				],
			] as const) {
				expect(runtime.jobs.find((job) => job.ownerItemId === space)?.remainingMs).toBe(
					100_000 - 100 * visits,
				);
				expect(runtime.items.find((item) => item.id === space)?.schedule).toMatchObject({
					remainingDurationMs: 100_000 - 100 * visits,
					pulseSequence: visits,
				});
				expect(
					runtime.items.find((item) => item.id === space)?.reactions?.watch.status,
				).toBe("fired");
				expect(runtime.items.find((item) => item.id === space)?.counters?.energy).toEqual({
					min: 0,
					max: 5,
					value: 5,
				});
			}
			expect(runtime.spaceExecutionByInstance?.[remote]?.schedule).toMatchObject({
				remainingDurationMs: 99_900,
				pulseSequence: 1,
			});
			expect(runtime.spaceExecutionByInstance?.[remote]?.reactions?.watch.status).toBe(
				"fired",
			);
			expect(runtime.time).toBe(720 + steps * 0.0375);
		}).pipe(
			useGameFx({
				config,
			}),
		),
	));

// Losing the cursor on hydration or crediting elapsed background time at entry changes canonical gameplay.
it("preserves a partial rotation through JSON save/load and resumes a newly current room without catch-up", () =>
	Effect.runSync(
		Effect.gen(function* () {
			const seed = yield* setupFx;
			const elapsedMs = BackgroundSimulationWindowMs * 2 + 500;
			const partial = yield* replayRuntimeStepsFx({
				runtime: seed,
				elapsedMs: 700,
			});
			const saved = StateSchema.parse(
				JSON.parse(
					JSON.stringify(
						fromRuntimeFn({
							runtime: partial.runtime,
						}),
					),
				),
			);
			expect(saved.spaceSimulationCursor).toBe(
				7 % Math.ceil(BackgroundSimulationWindowMs / 100),
			);
			const hydrated = yield* fromStateFx({
				state: saved,
			});
			const resumed = yield* replayRuntimeStepsFx({
				runtime: hydrated,
				elapsedMs: elapsedMs - 700,
			});
			const grouped = yield* replayRuntimeStepsFx({
				runtime: seed,
				elapsedMs,
			});
			expect(
				fromRuntimeFn({
					runtime: resumed.runtime,
				}),
			).toEqual(
				fromRuntimeFn({
					runtime: grouped.runtime,
				}),
			);
			const before = resumed.runtime.jobs.find(
				(job) => job.ownerItemId === remote,
			)?.remainingMs;
			const entered = yield* replayRuntimeStepsFx({
				runtime: {
					...resumed.runtime,
					currentSpace: remote,
				},
				elapsedMs: 100,
			});
			expect(
				entered.runtime.jobs.find((job) => job.ownerItemId === remote)?.remainingMs,
			).toBe((before ?? 0) - 100);
			expect(
				entered.runtime.items.find((item) => item.id === remote)?.schedule
					?.remainingDurationMs,
			).toBe((before ?? 0) - 100);
		}).pipe(
			useGameFx({
				config,
			}),
		),
	));
