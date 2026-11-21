import type { z } from "zod";
import type { IntervalSchema } from "~/item-schedule/schema/IntervalSchema";
import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import {
	createStartedEngineFixtureFx,
	restoreEngineFixtureFx,
} from "~test/engine-worker/support/createEngineFixtureFx";
import { ClockTestUids as U, createClockConfig } from "./clockSchedule.test/fixture";

it.effect(
	"restores UID-stable phases and replays each authored order on the shared stream without per-Interval seed invariance",
	() =>
		Effect.gen(function* () {
			const rollFn = (
				uid: number,
				intervalMs: number,
				counter: number,
				chance: number,
			): z.input<typeof IntervalSchema> => ({
				uid,
				intervalMs,
				type: "roll",
				roll: [
					{
						chance: 100,
						outcome: [
							{
								type: "counter",
								counterUid: counter,
								delta: 1,
							},
						],
					},
					{
						chance: 50,
						outcome: [
							{
								type: "counter",
								counterUid: chance,
								delta: 1,
							},
						],
					},
				],
			});
			const counterIds = [
				U.fastCounter,
				U.fastChance,
				U.slowCounter,
				U.slowChance,
			];
			const authored = createClockConfig(
				{
					counters: counterIds.map((uid) => ({
						uid,
						initial: 0,
						min: 0,
						max: 100,
					})),
					interval: [
						rollFn(U.fast, 200, U.fastCounter, U.fastChance),
						rollFn(U.slow, 300, U.slowCounter, U.slowChance),
					],
				},
				counterIds.map((uid) => ({
					uid,
					title: String(uid),
				})),
			);
			const engine = yield* createStartedEngineFixtureFx({
				config: prepareGameConfigFn(authored),
			});
			expect(engine.advanceFn(5).outcome.kind).toBe("ok");
			const checkpoint = engine.readCheckpointFn();
			expect(checkpoint.state.items[0]?.schedule).toEqual({
				[U.fast]: {
					remainingMs: 100,
				},
				[U.slow]: {
					remainingMs: 100,
				},
			});
			expect(checkpoint.state.items[0]?.counters?.[U.fastCounter]?.value).toBe(2);
			expect(checkpoint.state.items[0]?.counters?.[U.slowCounter]?.value).toBe(1);
			const finals = [];
			for (const reversed of [
				false,
				true,
			]) {
				const config = structuredClone(authored);
				if (reversed) config.items[U.clock].interval?.reverse();
				const prepared = prepareGameConfigFn(config);
				const replay = Effect.gen(function* () {
					const restored = yield* restoreEngineFixtureFx(prepared, checkpoint);
					expect(restored.readCheckpointFn()).toEqual(checkpoint);
					expect(restored.advanceFn().outcome.kind).toBe("ok");
					const first = restored.readCheckpointFn();
					expect(first.state.items[0]?.schedule).toEqual({
						[U.fast]: {
							remainingMs: 200,
						},
						[U.slow]: {
							remainingMs: 300,
						},
					});
					expect(first.state.items[0]?.counters?.[U.fastCounter]?.value).toBe(3);
					expect(first.state.items[0]?.counters?.[U.slowCounter]?.value).toBe(2);
					expect(restored.advanceFn(12).outcome.kind).toBe("ok");
					return restored.readCheckpointFn();
				});
				const final = yield* replay;
				expect(yield* replay).toEqual(final);
				finals.push(final);
			}
			expect(finals[0]?.state.items[0]?.schedule).toEqual(
				finals[1]?.state.items[0]?.schedule,
			);
			expect(finals[0]?.random).toEqual(finals[1]?.random);
			expect(finals[0]?.state.items[0]?.counters?.[U.fastCounter]?.value).toBe(9);
			expect(finals[1]?.state.items[0]?.counters?.[U.slowCounter]?.value).toBe(6);
		}),
);
