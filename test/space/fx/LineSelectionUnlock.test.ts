import { Effect } from "effect";
import { expect, it } from "vitest";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { applyLockOutcomeFx } from "~/outcome/fx/applyLockOutcomeFx";
import { readTimerLinesFn } from "~/item-schedule/fn/readTimerLinesFn";
import { advanceSpaceSchedulesFx } from "~/space/fx/advanceSpaceSchedulesFx";
import { useGameFx } from "~test/support/useGameFx";
import {
	configFn,
	locationFn,
	lockFn,
	spawnFn,
	spawnMarkerFx,
	spawnOwnerFx,
} from "~test/production-line/fx/LineSelectionLock.test/fixture";

it("rolls back Space timer unlocks after blocked attempts without replaying the Lifetime", () => {
	const config = configFn({
		a: [
			lockFn("condition:daytime"),
		],
		b: [
			lockFn("condition:nighttime"),
			spawnFn("output:a", 13),
		],
	});
	const home = config.spaces.find(({ uid }) => uid === "home")!;
	home.conditions = config.items.source.conditions;
	home.interval = config.items.source.interval;
	home.lifetime = config.items.source.lifetime;
	delete config.items.source.interval;
	delete config.items.source.lifetime;
	Effect.runSync(
		Effect.gen(function* () {
			yield* spawnOwnerFx();
			yield* spawnMarkerFx("blocker");
			yield* spawnMarkerFx("output", 7);
			yield* spawnMarkerFx("target", 5);
			let runtime = yield* readRuntimeFx();
			const space = locationFn().space;
			const generation = runtime.spaceExecutionByInstance![space].generation;
			for (const type of [
				"interval",
				"lifetime",
			] as const)
				runtime = yield* applyLockOutcomeFx({
					runtime,
					outcome: {
						type: "lock",
						pool: {
							owner: {
								type: "space",
								spaceUid: "home",
								execution: {
									space,
									generation,
								},
							},
							source: {
								type,
							},
						},
						lineUid: readTimerLinesFn(home, type)![0].uid,
						unlockConditionUid: "permit",
					},
				});
			const blocked = yield* advanceSpaceSchedulesFx({
				stepStart: runtime,
				runtime,
			});
			const waiting = blocked.runtime.spaceExecutionByInstance![space];
			expect(waiting.lineSelectionLocks).toEqual(
				runtime.spaceExecutionByInstance![space].lineSelectionLocks,
			);
			expect(waiting.schedule).toMatchObject({
				remainingDurationMs: 0,
				pulseSequence: 1,
			});
			expect(waiting.generation).toBe(generation);
			expect(blocked.runtime.items).toBe(runtime.items);
			expect(blocked.facts).toEqual([]);
			const freed = {
				...blocked.runtime,
				items: blocked.runtime.items.filter(({ item }) => item.uid !== "target"),
			};
			const retried = yield* advanceSpaceSchedulesFx({
				stepStart: freed,
				runtime: freed,
			});
			expect(retried.runtime.items).toHaveLength(16);
			expect(retried.runtime.spaceExecutionByInstance![space].lineSelectionLocks).toEqual({
				'["lifetime"]':
					runtime.spaceExecutionByInstance![space].lineSelectionLocks!['["lifetime"]'],
				'["interval"]': {
					lineUid: "b",
					unlockConditionUid: "condition:nighttime",
				},
			});
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});
