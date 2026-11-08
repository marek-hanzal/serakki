import { Effect } from "effect";
import { expect, it } from "vitest";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { attemptOutcomePlanFx } from "~/outcome/fx/attemptOutcomePlanFx";
import { useGameFx } from "~test/support/useGameFx";
import {
	createClockConfig,
	spawnClockItemFx,
} from "~test/item-schedule/fx/clockSchedule.test/fixture";

it("admits against the supplied snapshot and rejects the outer gate before an invalid outcome tail", () => {
	Effect.runSync(
		Effect.gen(function* () {
			yield* spawnClockItemFx();
			const day = yield* readRuntimeFx();
			const night = {
				...day,
				time: 0,
			};
			const subject = day.items[0];
			const attemptFx = (
				runtime: RuntimeSchema.Type,
				available: string,
				counterUid = "hits",
				leafAvailable?: string,
			) =>
				attemptOutcomePlanFx({
					definitions: subject.item,
					subject,
					origin: subject.location,
					runtime,
					available,
					randomSeed: "outer-admission",
					outcome: {
						type: "sequence",
						outcome: [
							{
								type: "counter",
								counterUid,
								delta: 1,
								available: leafAvailable,
							},
						],
					},
				});
			const refused = yield* attemptFx(night, "condition:daytime", "missing");
			expect(refused).toEqual({
				runtime: night,
				facts: [],
			});
			expect(refused.runtime).toBe(night);
			const error = yield* attemptFx(day, "missing", "missing").pipe(Effect.flip);
			expect(error).toMatchObject({
				_tag: "ConditionEvaluationError",
				conditionUid: "missing",
				reason: "missing-condition",
			});
			const accepted = yield* attemptFx(
				day,
				"condition:daytime",
				"hits",
				"condition:daytime",
			).pipe(
				Effect.provideService(RuntimeFx, {
					read: Effect.succeed(night),
				}),
			);
			expect(accepted.runtime.items[0].counters?.hits.value).toBe(1);
			expect(day.items[0].counters?.hits.value).toBe(0);
			expect(yield* readRuntimeFx()).toBe(day);
		}).pipe(
			useGameFx({
				config: createClockConfig(
					{
						ui: "detail",
						trigger: "open",
						production: undefined,
						interval: undefined,
						counters: [
							{
								uid: "hits",
								initial: 0,
								min: 0,
								max: 10,
							},
						],
					},
					[
						{
							uid: "hits",
							title: "Hits",
						},
					],
				),
			}),
		),
	);
});
