import { ClockTestUids as U } from "~test/item-schedule/fx/clockSchedule.test/fixture";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { advanceItemSchedulesFx } from "~/item-schedule/fx/advanceItemSchedulesFx";
import { useGameFx } from "~test/support/useGameFx";
import { spawnFx } from "./advanceItemSchedulesFx.test/fixture";
import { createClockConfig } from "./clockSchedule.test/fixture";

it("keeps ordered Self Counter pulse facts and pinned snapshots intact through saturation", () => {
	Effect.runSync(
		Effect.gen(function* () {
			const firstOwner = yield* spawnFx(U.clock, 0);
			const secondOwner = yield* spawnFx(U.clock, 1);
			const current = yield* readRuntimeFx();
			const initial = {
				...current,
				items: [
					secondOwner,
					firstOwner,
				],
			};
			const original = structuredClone(initial);
			Object.freeze(initial.items);
			const first = yield* advanceItemSchedulesFx({
				stepStart: initial,
				runtime: initial,
			});
			expect(first.facts).toEqual(
				[
					firstOwner.id,
					secondOwner.id,
				].map((itemId) => ({
					type: "outcome:applied",
					originItemId: itemId,
					effects: [
						{
							type: "counter",
							facts: [
								{
									type: "counter:changed",
									itemId,
									itemUid: U.clock,
									counterUid: U.hits,
									previous: {
										min: 0,
										max: 1,
										value: 0,
									},
									state: {
										min: 0,
										max: 1,
										value: 1,
									},
								},
							],
						},
					],
				})),
			);
			const pinned = structuredClone(first.runtime);
			Object.freeze(first.runtime.items);
			const saturated = yield* advanceItemSchedulesFx({
				stepStart: first.runtime,
				runtime: first.runtime,
			});
			expect(saturated.facts).toEqual([]);
			for (const [index, item] of saturated.runtime.items.entries()) {
				expect(item.counters?.[U.hits].value).toBe(1);
				expect(item.schedule?.[U.pulse]).toEqual({
					remainingMs: 100,
				});
				expect(item.revision).toBe(first.runtime.items[index].revision);
				expect(first.runtime.items[index].revision).not.toBe(initial.items[index].revision);
			}
			expect(initial).toEqual(original);
			expect(first.runtime).toEqual(pinned);
		}).pipe(
			useGameFx({
				config: createClockConfig(
					{
						production: undefined,
						ui: "detail",
						trigger: "open",
						counters: [
							{
								uid: U.hits,
								min: 0,
								max: 1,
								initial: 0,
							},
						],
						interval: [
							{
								uid: U.pulse,
								intervalMs: 100,
								type: "sequence",
								outcome: [
									{
										type: "counter",
										counterUid: U.hits,
										delta: 2,
									},
								],
							},
						],
					},
					[
						{
							uid: U.hits,
							title: "Hits",
						},
					],
				),
			}),
		),
	);
});
