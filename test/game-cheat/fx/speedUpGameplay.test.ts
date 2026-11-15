import { GameplaySpeedUpMultiplier } from "~/game-cheat/constant/GameplaySpeedUpMultiplier";
import { TickFx } from "~/game-tick/service/TickFx";
import type { TickPerformance } from "~/game-tick/type/TickPerformance";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { markCheatsEnabledFx } from "~/game-cheat/fx/markCheatsEnabledFx";
import { setSpeedUpGameplayFx } from "~/game-cheat/fx/setSpeedUpGameplayFx";
import { useGameFx } from "~test/support/useGameFx";
import { startLineFx } from "~test/production-job/support/startLineTestFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { wakeTickAfterFx } from "~test/game-tick/support/wakeTickAfterFx";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import {
	JobTestUids as U,
	createJobTestConfig,
	prepareJobLineFx,
} from "~test/production-job/support/jobTestConfig";

describe("Speed up", () => {
	it("applies the injected speed only while both switches are enabled without settling on toggle", () => {
		let cheatsEnabled = false;

		const result = Effect.runSync(
			Effect.gen(function* () {
				const owner = yield* prepareJobLineFx();
				yield* setSpeedUpGameplayFx({
					enabled: true,
				});
				yield* startLineFx({
					ownerItemId: owner.id,
					productionUid: U.line,
				});
				yield* wakeTickAfterFx({
					elapsedMs: SimulationStepMs,
				});
				const disabled = yield* readRuntimeFx();
				yield* Effect.sync(() => {
					cheatsEnabled = true;
				}).pipe(Effect.andThen(markCheatsEnabledFx()));
				const enabled = yield* readRuntimeFx();
				for (let step = 0; step < 4; step++) {
					yield* wakeTickAfterFx({
						elapsedMs: SimulationStepMs / 4,
					});
				}
				const accelerated = yield* readRuntimeFx();
				yield* setSpeedUpGameplayFx({
					enabled: false,
				});
				yield* wakeTickAfterFx({
					elapsedMs: SimulationStepMs,
				});
				const normal = yield* readRuntimeFx();
				yield* setSpeedUpGameplayFx({
					enabled: true,
				});
				const reenabled = yield* readRuntimeFx();
				for (let step = 0; step < 4; step++) {
					yield* wakeTickAfterFx({
						elapsedMs: SimulationStepMs / 4,
					});
				}
				return {
					disabled,
					enabled,
					accelerated,
					normal,
					reenabled,
					completed: yield* readRuntimeFx(),
				};
			}).pipe(
				useGameFx({
					cheatsEnabledFx: Effect.sync(() => cheatsEnabled),
					config: createJobTestConfig(),
					speedUpMultiplier: 4,
				}),
			),
		);
		expect(result.disabled.jobs[0]?.remainingMs).toBe(900);
		expect(result.enabled.jobs).toBe(result.disabled.jobs);
		expect(result.accelerated.jobs[0]?.remainingMs).toBe(500);
		expect(result.normal.jobs[0]?.remainingMs).toBe(400);
		expect(result.reenabled.jobs).toBe(result.normal.jobs);
		expect(result.completed.jobs).toEqual([]);
	});

	it("publishes at accelerated boundaries and discards overdue speed-up debt", () => {
		let cheatsEnabled = false;

		const samples: TickPerformance[] = [];
		const result = Effect.runSync(
			Effect.gen(function* () {
				const tick = yield* TickFx;
				tick.subscribePerformanceFn((sample) => samples.push(sample));
				const owner = yield* prepareJobLineFx();
				yield* Effect.sync(() => {
					cheatsEnabled = true;
				}).pipe(Effect.andThen(markCheatsEnabledFx()));
				yield* setSpeedUpGameplayFx({
					enabled: true,
				});
				yield* startLineFx({
					ownerItemId: owner.id,
					productionUid: U.line,
				});
				yield* wakeTickAfterFx({
					elapsedMs: 3,
				});
				const before = yield* readRuntimeFx();
				yield* wakeTickAfterFx({
					elapsedMs: 1,
				});
				const boundary = yield* readRuntimeFx();
				yield* wakeTickAfterFx({
					elapsedMs: 9000,
				});
				const delayed = yield* readRuntimeFx();
				expect(samples).toHaveLength(1);
				expect(samples[0]).toMatchObject({
					simulationBudgetMs: 200,
				});
				yield* wakeTickAfterFx({
					elapsedMs: 0,
				});
				const repeated = yield* readRuntimeFx();
				yield* setSpeedUpGameplayFx({
					enabled: false,
				});
				yield* wakeTickAfterFx({
					elapsedMs: 100,
				});
				const normal = yield* readRuntimeFx();
				return {
					before,
					boundary,
					delayed,
					repeated,
					normal,
				};
			}).pipe(
				useGameFx({
					cheatsEnabledFx: Effect.sync(() => cheatsEnabled),
					config: createJobTestConfig(),
					speedUpMultiplier: GameplaySpeedUpMultiplier,
				}),
			),
		);
		expect(result.before.jobs[0]?.remainingMs).toBe(1000);
		expect(result.boundary.jobs[0]?.remainingMs).toBe(900);
		expect(result.delayed.jobs[0]?.remainingMs).toBe(800);
		expect(result.repeated).toBe(result.delayed);
		expect(result.normal.jobs[0]?.remainingMs).toBe(700);
	});
});
