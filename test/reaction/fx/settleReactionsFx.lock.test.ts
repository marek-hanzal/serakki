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

// Missing proof: a waiting Reaction must adopt the released baseline even when its replacement blocks.
it("retains a transient unlock while a blocked Reaction waits and later succeeds", () => {
	const config = configFn({
		b: [
			count,
			lockFn("condition:nighttime"),
			spawnFn("output:a", 14),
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
			expect(waiting.runtime.items[0].lineSelectionLocks).toBeUndefined();
			expect(waiting.runtime.items[0].reactions?.r1.status).toBe("waiting");
			expect(waiting.runtime.items[0].counters?.count.value).toBe(0);
			expect(waiting.facts).toEqual([]);
			const retried = yield* settleReactionsFx({
				...waiting.runtime,
				items: waiting.runtime.items.filter(({ item }) => item.uid !== "output"),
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
