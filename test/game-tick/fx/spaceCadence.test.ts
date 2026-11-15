import { Effect } from "effect";
import { expect, it } from "vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { readSavableCheckpointFn } from "~/game-persistence/fn/readSavableCheckpointFn";
import { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { startLineFx } from "~test/production-job/support/startLineTestFx";
import {
	multiSpaceTestConfig,
	MultiSpaceTestUids as U,
} from "~test/space/support/multiSpaceTestConfig";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";

const intervalUid = 302;
const phaseUid = 303;
const energyUid = 304;
const config = GameConfigSchema.parse({
	...multiSpaceTestConfig,
	counters: [
		{
			uid: energyUid,
			title: "Energy",
		},
	],
	items: {
		...multiSpaceTestConfig.items,
		[U.worker]: {
			...multiSpaceTestConfig.items[U.worker],
			production: {
				lines: [
					{
						...multiSpaceTestConfig.items[U.worker]!.production?.lines[0],
						runtimeMs: 100_000,
					},
				],
			},
			interval: [
				{
					uid: intervalUid,
					intervalMs: 100,
					type: "sequence",
					outcome: [],
				},
				{
					uid: phaseUid,
					intervalMs: 100000,
					type: "sequence",
					outcome: [],
				},
			],
			counters: [
				{
					uid: energyUid,
					min: 0,
					max: 10,
					initial: 10,
				},
			],
		},
	},
});

const setupFx = Effect.gen(function* () {
	const owners: RuntimeItemSchema.Type[] = [];
	for (const spaceUid of [
		U.home,
		U.room2,
	]) {
		const owner = yield* spawnItemFx({
			itemUid: U.worker,
			spaceUid,
			position: {
				x: 0,
				y: 0,
			},
		});
		owners.push(owner);
		yield* startLineFx({
			ownerItemId: owner.id,
			productionUid: U.run,
		});
	}
	return {
		owners,
		checkpoint: yield* (yield* RuntimeStoreFx).readCheckpoint,
	};
});

// A room's presentation must not change the Job or Interval work it earns.
it("credits every initialized room exactly once per fixed step", () =>
	Effect.runSync(
		Effect.gen(function* () {
			const { owners } = yield* setupFx;
			const elapsedMs = 500;
			yield* advanceRuntimeElapsedFx({
				elapsedMs,
			});
			const runtime = yield* readRuntimeFx();
			for (const owner of owners) {
				expect(runtime.jobs.find((job) => job.ownerItemId === owner.id)?.remainingMs).toBe(
					100_000 - elapsedMs,
				);
				expect(runtime.items.find((item) => item.id === owner.id)?.schedule).toEqual({
					[intervalUid]: {
						remainingMs: 100,
					},
					[phaseUid]: {
						remainingMs: 100_000 - elapsedMs,
					},
				});
				expect(
					runtime.items.find((item) => item.id === owner.id)?.counters?.[energyUid],
				).toEqual({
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
it("preserves all-room progress through JSON save/load and navigation", () => {
	const seed = Effect.runSync(
		setupFx.pipe(
			useGameFx({
				config,
			}),
		),
	);
	const elapsedMs = 2500;
	const saved = Effect.runSync(
		Effect.gen(function* () {
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 700,
			});
			return CheckpointSchema.parse(
				JSON.parse(
					JSON.stringify(
						readSavableCheckpointFn(yield* (yield* RuntimeStoreFx).readCheckpoint),
					),
				),
			);
		}).pipe(
			useGameFx({
				config,
				checkpoint: seed.checkpoint,
			}),
		),
	);
	const { resumed, entered } = Effect.runSync(
		Effect.gen(function* () {
			expect(yield* (yield* RuntimeStoreFx).readCheckpoint).toEqual(saved);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: elapsedMs - 700,
			});
			const resumed = yield* (yield* RuntimeStoreFx).readCheckpoint;
			const remote = readSpaceInstanceIdFn({
				spaces: resumed.state.spaces,
				spaceUid: U.room2,
			});
			if (remote === undefined) throw new Error("Expected the initialized second Board");
			yield* modifyRuntimeFx((runtime) =>
				Effect.succeed([
					undefined,
					{
						...runtime,
						currentSpace: remote,
					},
				] as const),
			);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			return {
				resumed,
				entered: yield* readRuntimeFx(),
			};
		}).pipe(
			useGameFx({
				config,
				checkpoint: saved,
			}),
		),
	);
	const grouped = Effect.runSync(
		Effect.gen(function* () {
			yield* advanceRuntimeElapsedFx({
				elapsedMs,
			});
			return yield* (yield* RuntimeStoreFx).readCheckpoint;
		}).pipe(
			useGameFx({
				config,
				checkpoint: seed.checkpoint,
			}),
		),
	);
	expect(resumed.state).toEqual(grouped.state);
	expect(resumed.identityCursor).toBe(grouped.identityCursor);
	expect(resumed.random).toEqual(grouped.random);
	// Split replay accepts two outer writes; one grouped replay accepts one.
	expect(resumed.sequence).toBe(grouped.sequence + 1);
	for (const owner of seed.owners) {
		expect(entered.jobs.find((job) => job.ownerItemId === owner.id)?.remainingMs).toBe(
			100_000 - elapsedMs - 100,
		);
		expect(
			entered.items.find((item) => item.id === owner.id)?.schedule?.[phaseUid].remainingMs,
		).toBe(100_000 - elapsedMs - 100);
	}
});
