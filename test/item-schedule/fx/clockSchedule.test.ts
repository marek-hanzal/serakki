import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import { removeRuntimeItemForTestFx } from "~test/item-interaction/support/removeRuntimeItemForTestFx";
import { existsWhen } from "~test/production-line/support/lineTestRuntime";
import { createLine } from "~test/game-config-validation/support/gameValidationTestSource";
import { createClockConfig, spawnClockItemFx, tickClockFx } from "./clockSchedule.test/fixture";

const ownerItemId = "runtime:clock";

describe("Clock schedule boundaries", () => {
	it("pauses lifetime through rules while interval phase and accepted production continue", () => {
		const config = createClockConfig({
			lifetime: {
				durationMs: 1000,
				enable: false,
				rules: [
					{
						type: "enable",
						when: [
							existsWhen("permit"),
						],
					},
				],
			},
			interval: {
				intervalMs: 250,
			},
		});
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* spawnClockItemFx();
				const permit = yield* spawnClockItemFx("permit", 5);
				const running = yield* tickClockFx(300);
				yield* removeRuntimeItemForTestFx({
					itemId: permit.id,
					revision: permit.revision,
				});
				const paused = yield* tickClockFx(300);
				yield* spawnClockItemFx("permit", 5);
				const resumed = yield* tickClockFx(100);
				return {
					running,
					paused,
					resumed,
				};
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
		expect(
			result.running.items.find((item) => item.id === ownerItemId)?.schedule,
		).toMatchObject({
			remainingIntervalMs: 200,
			remainingDurationMs: 700,
		});
		expect(result.paused.items.find((item) => item.id === ownerItemId)?.schedule).toMatchObject(
			{
				remainingIntervalMs: 150,
				remainingDurationMs: 700,
			},
		);
		expect(result.paused.jobs).toMatchObject([
			{
				remainingMs: 100,
			},
		]);
		expect(
			result.resumed.items.find((item) => item.id === ownerItemId)?.schedule,
		).toMatchObject({
			remainingIntervalMs: 50,
			remainingDurationMs: 600,
		});
		expect(result.resumed.jobs).toHaveLength(1);
	});

	it("consumes pulses while interval line rules reject admission", () => {
		const config = createClockConfig({
			lifetime: {
				durationMs: 1000,
				enable: false,
				rules: [],
			},
			interval: {
				intervalMs: 250,
			},
			lines: [
				{
					...createLine({
						uid: "conditional",
						trigger: "clock-interval",
						default: false,
					}),
					enable: false,
					rules: [
						{
							type: "enable",
							when: [
								existsWhen("permit"),
							],
						},
					],
				},
			],
		});
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* spawnClockItemFx();
				const rejected = yield* tickClockFx(300);
				yield* spawnClockItemFx("permit", 5);
				const admitted = yield* tickClockFx(200);
				return {
					rejected,
					admitted,
				};
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
		expect(
			result.rejected.items.find((item) => item.id === ownerItemId)?.schedule,
		).toMatchObject({
			remainingDurationMs: 1000,
			remainingIntervalMs: 200,
			pulseSequence: 1,
		});
		expect(result.rejected.jobs).toHaveLength(0);
		expect(
			result.admitted.items.find((item) => item.id === ownerItemId)?.schedule,
		).toMatchObject({
			remainingDurationMs: 1000,
			remainingIntervalMs: 250,
			pulseSequence: 2,
		});
		expect(result.admitted.jobs).toHaveLength(1);
	});
});
