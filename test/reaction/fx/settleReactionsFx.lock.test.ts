import { Effect } from "effect";
import { expect, it } from "vitest";
import { forceRemoveRuntimeItemFx } from "~/game-runtime/fx/forceRemoveRuntimeItemFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { settleReactionsFx } from "~/reaction/fx/settleReactionsFx";
import { applyLockOutcomeFx } from "~/outcome/fx/applyLockOutcomeFx";
import { useGameFx } from "~test/support/useGameFx";
import {
	configFn,
	count,
	locationFn,
	lockFn,
	poolFn,
	spawnFn,
	spawnMarkerFx,
	spawnOwnerFx,
} from "~test/production-line/fx/LineSelectionLock.test/fixture";
import { createReactionCycleConfigFn, outcomeTableFn } from "./settleReactionsFx.test/fixture";

it("preserves independent Reaction locks across rearming and waits on unavailable locked Lines", () => {
	const config = configFn({
		a: [
			lockFn("condition:nighttime"),
			count,
		],
	});
	delete config.items.source.interval;
	delete config.items.source.lifetime;
	config.items.source.reactions = config.items.source.reactions!.map((reaction) => ({
		...reaction,
		conditionUid: "permit",
	}));
	Effect.runSync(
		Effect.gen(function* () {
			yield* spawnOwnerFx();
			yield* spawnMarkerFx("output");
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const fired = (yield* readRuntimeFx()).items[0];
			expect(fired.counters?.count.value).toBe(2);
			expect(Object.keys(fired.lineSelectionLocks ?? {})).toHaveLength(2);
			expect(Object.values(fired.reactions ?? {}).map(({ status }) => status)).toEqual([
				"fired",
				"fired",
			]);
			yield* modifyRuntimeFx((runtime) =>
				Effect.gen(function* () {
					const removed = yield* forceRemoveRuntimeItemFx({
						runtime,
						item: runtime.items.find(({ item }) => item.uid === "output")!,
						origin: locationFn(6),
					});
					return [
						undefined,
						removed.runtime,
						removed.facts,
					] as const;
				}),
			);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			expect(
				Object.values((yield* readRuntimeFx()).items[0].reactions ?? {}).map(
					({ status }) => status,
				),
			).toEqual([
				"armed",
				"armed",
			]);
			yield* spawnMarkerFx("blocker", 7);
			yield* spawnMarkerFx("output");
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const waiting = (yield* readRuntimeFx()).items[0];
			expect(waiting.counters?.count.value).toBe(2);
			expect(waiting.lineSelectionLocks).toEqual(fired.lineSelectionLocks);
			expect(Object.values(waiting.reactions ?? {}).map(({ status }) => status)).toEqual([
				"waiting",
				"waiting",
			]);
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});

it("restores a waiting Reaction's old Lock after a blocked replacement and retries unlock normally", () => {
	const config = configFn({
		b: [
			count,
			lockFn("condition:nighttime"),
			spawnFn("output:a", 13),
		],
	});
	delete config.items.source.interval;
	delete config.items.source.lifetime;
	config.items.source.reactions = [
		{
			...config.items.source.reactions![0],
			conditionUid: "condition:daytime",
		},
	];
	Effect.runSync(
		Effect.gen(function* () {
			yield* spawnOwnerFx();
			yield* spawnMarkerFx("blocker");
			yield* spawnMarkerFx("output", 7);
			yield* spawnMarkerFx("target", 5);
			const runtime = yield* applyLockOutcomeFx({
				runtime: yield* readRuntimeFx(),
				outcome: {
					type: "lock",
					pool: poolFn({
						type: "reaction",
						uid: "r1",
					}),
					lineUid: "reaction:a",
					unlockConditionUid: "permit",
				},
			});
			const waiting = yield* settleReactionsFx(runtime);
			expect(waiting.runtime.items[0].lineSelectionLocks).toEqual(
				runtime.items[0].lineSelectionLocks,
			);
			expect(waiting.runtime.items[0].reactions?.r1.status).toBe("waiting");
			expect(waiting.runtime.items[0].counters?.count.value).toBe(0);
			expect(waiting.facts).toEqual([]);
			const transient = yield* settleReactionsFx({
				...waiting.runtime,
				items: waiting.runtime.items.filter(({ item }) => item.uid !== "output"),
			});
			expect(transient.runtime.items[0].reactions?.r1.status).toBe("waiting");
			expect(transient.runtime.items[0].counters?.count.value).toBe(0);
			expect(transient.runtime.items[0].lineSelectionLocks).toEqual(
				runtime.items[0].lineSelectionLocks,
			);
			const retried = yield* settleReactionsFx({
				...waiting.runtime,
				items: waiting.runtime.items.filter(({ item }) => item.uid !== "target"),
			});
			expect(retried.runtime.items[0].reactions?.r1.status).toBe("fired");
			expect(retried.runtime.items[0].counters?.count.value).toBe(1);
			expect(Object.values(retried.runtime.items[0].lineSelectionLocks ?? {})).toEqual([
				{
					lineUid: "reaction:b",
					unlockConditionUid: "condition:nighttime",
				},
			]);
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});

it("publishes the earlier Interval unlock while rolling back unlocks from an overflowing Reaction phase", () => {
	const config = createReactionCycleConfigFn();
	config.start.time = 599.975;
	const intervalLock = {
		lineUid: "earlier-interval",
		unlockConditionUid: "condition:daytime",
	};
	const reactionLock = {
		lineUid: "down",
		unlockConditionUid: "high",
	};
	config.items.source.interval = {
		intervalMs: 100,
		lines: [
			{
				uid: intervalLock.lineUid,
				title: "Set world time",
				input: [],
				weight: 1,
				outcome: outcomeTableFn([
					{
						type: "time",
						time: 720,
					},
				]),
			},
		],
	};
	Effect.runSync(
		Effect.gen(function* () {
			yield* spawnOwnerFx();
			yield* modifyRuntimeFx((runtime) =>
				Effect.gen(function* () {
					const intervalLocked = yield* applyLockOutcomeFx({
						runtime,
						outcome: {
							type: "lock",
							pool: poolFn(),
							...intervalLock,
						},
					});
					const locked = yield* applyLockOutcomeFx({
						runtime: intervalLocked,
						outcome: {
							type: "lock",
							pool: poolFn({
								type: "reaction",
								uid: "down",
							}),
							...reactionLock,
						},
					});
					return [
						undefined,
						locked,
					] as const;
				}),
			);
			const before = yield* readRuntimeFx();
			expect(Object.values(before.items[0]?.lineSelectionLocks ?? {})).toEqual([
				intervalLock,
				reactionLock,
			]);

			const tick = yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const after = yield* readRuntimeFx();
			expect(tick.rejections).toBe(1);
			expect(after.time).toBe(720);
			expect(after.items[0]?.counters?.energy.value).toBe(0);
			expect(Object.values(after.items[0]?.lineSelectionLocks ?? {})).toEqual([
				reactionLock,
			]);
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});
