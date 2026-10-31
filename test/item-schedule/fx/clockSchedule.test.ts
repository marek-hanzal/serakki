import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { useGameFx } from "~test/support/useGameFx";
import { removeRuntimeItemForTestFx } from "~test/item-interaction/support/removeRuntimeItemForTestFx";
import {
	createLine,
	createOutput,
} from "~test/game-config-validation/support/gameValidationTestSource";
import { createClockConfig, spawnClockItemFx, tickClockFx } from "./clockSchedule.test/fixture";

const ownerItemId = "runtime:clock";

describe("Clock schedule boundaries", () => {
	it("keeps elapsed timers independent of paused Production conditions", () => {
		const config = createClockConfig({
			lifetime: {
				durationMs: 1000,
				lines: [],
			},
			interval: {
				intervalMs: 250,
				lines: [],
			},
			lines: [
				{
					...createLine({
						uid: "b",
					}),
					enable: "condition:clock:permit",
				},
			],
			production: {
				maxQueueSize: 1,
				lines: [
					{
						uid: "b",
						lineUid: "b",
						runtimeMs: 600,
						default: false,
						ui: "default",
						show: "condition:always",
						hide: "condition:never",
					},
				],
			},
		});
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* spawnClockItemFx();
				const permit = yield* spawnClockItemFx("permit", 5);
				yield* enqueueLineFx({
					ownerItemId,
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: "b",
					}),
				});
				const running = yield* tickClockFx(300);
				yield* removeRuntimeItemForTestFx({
					itemId: permit.id,
					revision: permit.revision,
				});
				const paused = yield* tickClockFx(300);
				yield* spawnClockItemFx("permit", 5);
				return {
					running,
					paused,
					resumed: yield* tickClockFx(100),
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
		expect(result.running.jobs[0].remainingMs).toBe(400);
		expect(result.paused.items.find((item) => item.id === ownerItemId)?.schedule).toMatchObject(
			{
				remainingIntervalMs: 150,
				remainingDurationMs: 400,
			},
		);
		expect(result.paused.jobs[0].remainingMs).toBe(400);
		expect(
			result.resumed.items.find((item) => item.id === ownerItemId)?.schedule,
		).toMatchObject({
			remainingIntervalMs: 50,
			remainingDurationMs: 300,
		});
		expect(result.resumed.jobs[0].remainingMs).toBe(300);
	});

	it("consumes rejected pulses and immediately applies a later eligible Line without queued work", () => {
		const config = createClockConfig({
			production: undefined,
			lifetime: {
				durationMs: 1000,
				lines: [],
			},
			interval: {
				intervalMs: 250,
				lines: [
					{
						lineUid: "conditional",
						weight: 1,
					},
				],
			},
			lines: [
				{
					...createLine({
						uid: "conditional",
						outcome: createOutput([
							{
								itemUid: "result",
							},
						]),
					}),
					enable: "condition:clock:permit",
				},
			],
		});
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* spawnClockItemFx();
				const rejected = yield* tickClockFx(300);
				yield* spawnClockItemFx("permit", 5);
				return {
					rejected,
					admitted: yield* tickClockFx(200),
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
			remainingDurationMs: 700,
			remainingIntervalMs: 200,
			pulseSequence: 1,
		});
		expect(result.rejected.items.some((item) => item.item.uid === "result")).toBe(false);
		expect(
			result.admitted.items.find((item) => item.id === ownerItemId)?.schedule,
		).toMatchObject({
			remainingDurationMs: 500,
			remainingIntervalMs: 250,
			pulseSequence: 2,
		});
		expect(result.admitted.items.filter((item) => item.item.uid === "result")).toHaveLength(1);
		for (const runtime of [
			result.rejected,
			result.admitted,
		]) {
			expect(runtime.jobs).toEqual([]);
			expect(runtime.jobQueue).toEqual([]);
		}
	});
});
