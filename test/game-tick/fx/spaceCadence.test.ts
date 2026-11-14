import { Effect } from "effect";
import { expect, it } from "vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { replayRuntimeStepsFx } from "~/game-tick/fx/replayRuntimeStepsFx";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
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
	counters: [
		{
			uid: "energy",
			title: "Energy",
		},
	],
	items: {
		...multiSpaceTestConfig.items,
		worker: {
			...multiSpaceTestConfig.items.worker,
			production: {
				lines: [
					{
						...multiSpaceTestConfig.items.worker.production?.lines[0],
						runtimeMs: 100_000,
					},
				],
			},
			interval: [
				{
					uid: "interval",
					intervalMs: 100,
					type: "sequence",
					outcome: [],
				},
				{
					uid: "phase",
					intervalMs: 100000,
					type: "sequence",
					outcome: [],
				},
			],
			counters: [
				{
					uid: "energy",
					min: 0,
					max: 10,
					initial: 10,
				},
			],
		},
	},
	spaces: multiSpaceTestConfig.spaces.map((space) =>
		space.uid !== "room-2"
			? space
			: {
					...space,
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
			productionUid: "line:worker:run",
		});
	}
	return yield* readRuntimeFx();
});

// A room's presentation must not change the Job or Interval work it earns.
it("credits every initialized room exactly once per fixed step", () =>
	Effect.runSync(
		Effect.gen(function* () {
			const seed = yield* setupFx;
			const elapsedMs = 500;
			const { runtime } = yield* replayRuntimeStepsFx({
				runtime: seed,
				elapsedMs,
			});
			for (const space of [
				home,
				remote,
			]) {
				expect(runtime.jobs.find((job) => job.ownerItemId === space)?.remainingMs).toBe(
					100_000 - elapsedMs,
				);
				expect(runtime.items.find((item) => item.id === space)?.schedule).toEqual({
					interval: {
						remainingMs: 100,
						pulseSequence: 5,
					},
					phase: {
						remainingMs: 100_000 - elapsedMs,
						pulseSequence: 0,
					},
				});
				expect(runtime.items.find((item) => item.id === space)?.counters?.energy).toEqual({
					min: 0,
					max: 10,
					value: 10,
				});
			}
			expect(runtime.time).toBe(720.1875);
		}).pipe(
			useGameFx({
				config,
			}),
		),
	));

// Hydration and navigation cannot add or discard work from the common fixed-step clock.
it("preserves all-room progress through JSON save/load and navigation", () =>
	Effect.runSync(
		Effect.gen(function* () {
			const seed = yield* setupFx;
			const elapsedMs = 2500;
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
			const entered = yield* replayRuntimeStepsFx({
				runtime: {
					...resumed.runtime,
					currentSpace: remote,
				},
				elapsedMs: 100,
			});
			for (const space of [
				home,
				remote,
			]) {
				expect(
					entered.runtime.jobs.find((job) => job.ownerItemId === space)?.remainingMs,
				).toBe(100_000 - elapsedMs - 100);
				expect(
					entered.runtime.items.find((item) => item.id === space)?.schedule?.phase
						.remainingMs,
				).toBe(100_000 - elapsedMs - 100);
			}
		}).pipe(
			useGameFx({
				config,
			}),
		),
	));
