import { optimizeGameConfigFn } from "~/game-config/fn/optimizeGameConfigFn";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { replayRuntimeStepsFx } from "~/game-tick/fx/replayRuntimeStepsFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { useGameFx } from "~test/support/useGameFx";
import { createClockConfig, spawnClockItemFx } from "./clockSchedule.test/fixture";

describe("weighted Clock admission", () => {
	it("keeps ordered weighted rolls on the same pulse seeds when optimized and hydrated", () => {
		const incrementFn = (delta: number) => ({
			type: "counter" as const,
			counterUid: "pulses",
			delta,
		});
		const config = createClockConfig({
			production: undefined,
			counters: [
				{
					uid: "pulses",
					initial: 0,
					min: 0,
				},
			],
			interval: [
				{
					uid: "interval",
					intervalMs: 100,
					type: "roll-set",
					sets: [
						{
							type: "roll",
							weight: 2,
							available: "condition:clock:self",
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
							available: "condition:clock:not-self",
							outcome: [
								incrementFn(1000),
							],
						},
					],
					available: "condition:clock:self",
				},
			],
		});
		config.counters = [
			{
				uid: "pulses",
				title: "Pulses",
			},
		];
		const optimized = optimizeGameConfigFn(config);
		expect(optimized.items.clock.interval?.[0]).toMatchObject({
			type: "roll-set",
			available: "condition:clock:self",
		});
		const state = Effect.runSync(
			Effect.gen(function* () {
				yield* spawnClockItemFx();
				const first = yield* replayRuntimeStepsFx({
					runtime: yield* readRuntimeFx(),
					elapsedMs: 300,
				});
				return StateSchema.parse(
					JSON.parse(
						JSON.stringify(
							fromRuntimeFn({
								runtime: first.runtime,
							}),
						),
					),
				);
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
		expect(state.items[0]?.schedule?.interval.pulseSequence).toBe(3);

		const replay = Effect.gen(function* () {
			const { facts, runtime } = yield* replayRuntimeStepsFx({
				runtime: yield* readRuntimeFx(),
				elapsedMs: 3000,
			});
			return {
				facts,
				state: fromRuntimeFn({
					runtime,
				}),
			};
		});
		const weighted = Effect.runSync(
			replay.pipe(
				useGameFx({
					config,
					state,
				}),
			),
		);
		const direct = Effect.runSync(
			replay.pipe(
				useGameFx({
					config: optimized,
					state,
				}),
			),
		);
		expect(weighted.facts.length).toBeGreaterThanOrEqual(30);
		expect(direct).toEqual(weighted);
		expect(direct.state.items[0]?.schedule?.interval.pulseSequence).toBe(33);
	});
});
