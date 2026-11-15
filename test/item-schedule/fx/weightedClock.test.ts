import { ClockTestUids as U } from "~test/item-schedule/fx/clockSchedule.test/fixture";
import { optimizeGameConfigFn } from "~/game-config/fn/optimizeGameConfigFn";
import { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { replayRuntimeStepsFx } from "~/game-tick/fx/replayRuntimeStepsFx";
import { useGameFx } from "~test/support/useGameFx";
import { createClockConfig, spawnClockItemFx } from "./clockSchedule.test/fixture";

describe("weighted Clock admission", () => {
	it("keeps ordered weighted rolls on the same restored world random stream when optimized and hydrated", () => {
		const incrementFn = (delta: number) => ({
			type: "counter" as const,
			counterUid: U.pulses,
			delta,
		});
		const config = createClockConfig({
			production: undefined,
			counters: [
				{
					uid: U.pulses,
					initial: 0,
					min: 0,
				},
			],
			interval: [
				{
					uid: U.interval,
					intervalMs: 100,
					type: "roll-set",
					sets: [
						{
							type: "roll",
							weight: 2,
							available: U.self,
							roll: [
								{
									chance: 0,
									outcome: [
										incrementFn(1000),
									],
								},
								{
									chance: 0.45,
									outcome: [
										incrementFn(1),
									],
								},
								{
									chance: 1,
									outcome: [
										incrementFn(10),
									],
								},
								{
									chance: 0.5,
									outcome: [
										incrementFn(2),
									],
								},
							],
						},
						{
							type: "roll",
							weight: 5,
							roll: [
								{
									chance: 0.7,
									outcome: [
										incrementFn(3),
									],
								},
								{
									chance: 1,
									outcome: [
										incrementFn(4),
									],
								},
							],
						},
						{
							type: "sequence",
							weight: 99,
							available: U.notSelf,
							outcome: [
								incrementFn(1000),
							],
						},
					],
					available: U.self,
				},
			],
		});
		config.counters = [
			{
				uid: U.pulses,
				title: "Pulses",
			},
		];
		const optimized = optimizeGameConfigFn(config);
		expect(optimized.items[U.clock].interval?.[0]).toMatchObject({
			type: "roll-set",
			available: U.self,
		});
		const checkpoint = Effect.runSync(
			Effect.gen(function* () {
				yield* spawnClockItemFx();
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 300,
				});
				return CheckpointSchema.parse(
					JSON.parse(JSON.stringify(yield* (yield* RuntimeStoreFx).readCheckpoint)),
				);
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
		expect(checkpoint.state.items[0]?.schedule?.[U.interval]).toEqual({
			remainingMs: 100,
		});
		expect(checkpoint.state.time).toBe(720.1125);
		const replay = Effect.gen(function* () {
			const stepped = yield* modifyRuntimeFx((runtime) =>
				replayRuntimeStepsFx({
					runtime,
					elapsedMs: 3000,
				}).pipe(
					Effect.map(
						(result) =>
							[
								result,
								result.runtime,
								result.facts,
							] as const,
					),
				),
			);
			return {
				facts: stepped.facts,
				checkpoint: yield* (yield* RuntimeStoreFx).readCheckpoint,
			};
		});
		const weighted = Effect.runSync(
			replay.pipe(
				useGameFx({
					config,
					checkpoint,
				}),
			),
		);
		const direct = Effect.runSync(
			replay.pipe(
				useGameFx({
					config: optimized,
					checkpoint,
				}),
			),
		);
		expect(weighted.facts.length).toBeGreaterThanOrEqual(30);
		expect(direct).toEqual(weighted);
		expect(direct.checkpoint.state.items[0]?.schedule?.[U.interval]).toEqual({
			remainingMs: 100,
		});
		expect(direct.checkpoint.state.time).toBe(721.2375);
		expect(direct.checkpoint.random).not.toEqual(checkpoint.random);
	});
});
