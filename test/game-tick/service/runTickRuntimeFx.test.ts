import { Deferred, Effect, Fiber } from "effect";
import { describe, expect, it } from "vitest";

import { useGameFx } from "~test/support/useGameFx";
import { bufferInputMaterialForTestFx } from "~test/support/bufferInputMaterialForTestFx";
import { startLineFx } from "~test/production-job/support/startLineTestFx";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { removeRuntimeItemForTestFx } from "~test/item-interaction/support/removeRuntimeItemForTestFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { advanceRuntimeStepFx } from "~/game-tick/fx/advanceRuntimeStepFx";
import { runTickRuntimeByFx } from "~test/game-tick/support/runTickRuntimeByFx";
import { TickClockFx } from "~/game-tick/context/TickClockFx";
import { TickFx } from "~/game-tick/service/TickFx";
import { createJobTestConfig, prepareJobLineFx } from "~test/production-job/support/jobTestConfig";
import { existsWhen } from "~test/production-line/support/lineTestRuntime";
import {
	createFixedStepTestConfig,
	prepareFixedStepRuntimeFx,
	summarizeFixedStepRuntimeFn,
} from "~test/game-tick/support/fixedStepTestRuntime";

const props = {
	ownerItemId: "runtime:forge",
	lineUid: "line:forge:run",
};

const removeAvailableWaterFx = Effect.fn("removeAvailableWaterFx")(function* () {
	const runtime = yield* readRuntimeFx();
	for (const water of runtime.items.filter(
		(item) => item.item.uid === "water" && item.location.scope === "board",
	)) {
		yield* removeRuntimeItemForTestFx({
			itemId: water.id,
			revision: water.revision,
		});
	}
});

const refillBufferedWaterFx = Effect.fn("refillBufferedWaterFx")(function* () {
	for (let index = 0; index < 3; index += 1) {
		const water = yield* spawnItemFx({
			id: `runtime:water:refill:${index}`,
			itemUid: "water",
			location: {
				scope: "board",
				space: 0,
				position: {
					x: 3,
					y: 0,
				},
			},
		});
		yield* bufferInputMaterialForTestFx({
			ownerItemId: props.ownerItemId,
			lineUid: props.lineUid,
			inputIndex: 0,
			sourceItemId: water.id,
			sourceItemRevision: water.revision,
		});
	}
});

const createLiveRuleConfig = () => {
	const base = createJobTestConfig(2);
	const forge = base.items.forge;
	return GameConfigSchema.parse({
		...base,
		items: {
			...base.items,
			permit: {
				...base.items.tool,
				uid: "permit",
				title: "Permit",
				description: "Keeps the forge enabled.",
			},
			forge: {
				...forge,
				lines: forge.lines.map((line) => ({
					...line,
					rules: [
						{
							type: "enable",
							when: [
								existsWhen("permit"),
							],
						},
					],
				})),
			},
		},
	});
};

describe("TickFx elapsed budget", () => {
	it("caps one missing host interval at ten minutes and retires the discarded debt", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* prepareJobLineFx();
				yield* startLineFx(props);
				yield* runTickRuntimeByFx({
					elapsedMs: 6 * 60 * 60 * 1000,
				});
				const afterGap = yield* readRuntimeFx();
				yield* runTickRuntimeByFx({
					elapsedMs: 0,
				});
				const afterRepeatedWake = yield* readRuntimeFx();
				yield* runTickRuntimeByFx({
					elapsedMs: 100,
				});
				return {
					afterGap,
					afterRepeatedWake,
					afterNextStep: yield* readRuntimeFx(),
				};
			}).pipe(
				useGameFx({
					config: createJobTestConfig(2, 60 * 60 * 1000),
				}),
			),
		);
		expect(result.afterGap.jobs[0]?.remainingMs).toBe(50 * 60 * 1000);
		expect(result.afterRepeatedWake).toBe(result.afterGap);
		expect(result.afterNextStep.jobs[0]?.remainingMs).toBe(50 * 60 * 1000 - 100);
	});
	it("accumulates wall time until the exact fixed-step boundary", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* prepareJobLineFx();
				yield* startLineFx(props);
				yield* runTickRuntimeByFx({
					elapsedMs: 99,
				});
				const beforeBoundary = yield* readRuntimeFx();
				yield* runTickRuntimeByFx({
					elapsedMs: 1,
				});
				return {
					atBoundary: yield* readRuntimeFx(),
					beforeBoundary,
				};
			}).pipe(
				useGameFx({
					config: createJobTestConfig(),
				}),
			),
		);

		expect(result.beforeBoundary.jobs[0]?.remainingMs).toBe(1_000);
		expect(result.atBoundary.jobs[0]?.remainingMs).toBe(900);
	});

	it("does not publish an unchanged idle Runtime and advances after an external command", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				const beforeIdle = yield* (yield* CommittedTransitionsFx).read;
				yield* runTickRuntimeByFx({
					elapsedMs: 200,
				});
				yield* runTickRuntimeByFx({
					elapsedMs: 2_000,
				});
				const afterIdle = yield* (yield* CommittedTransitionsFx).read;

				yield* prepareJobLineFx();
				yield* startLineFx(props);
				const afterCommand = yield* (yield* CommittedTransitionsFx).read;
				yield* runTickRuntimeByFx({
					elapsedMs: 200,
				});
				const afterRearmedTick = yield* (yield* CommittedTransitionsFx).read;

				return {
					afterCommand,
					afterIdle,
					afterRearmedTick,
					beforeIdle,
				};
			}).pipe(
				useGameFx({
					config: createJobTestConfig(),
				}),
			),
		);

		expect(result.afterIdle).toBe(result.beforeIdle);
		expect(result.afterIdle.sequence).toBe(0);
		expect(result.afterRearmedTick.sequence).toBe(result.afterCommand.sequence + 1);
		expect(result.afterRearmedTick.runtime.jobs[0]?.remainingMs).toBe(800);
	});

	it("serializes concurrent elapsed impulses without losing time", async () => {
		const result = await Effect.runPromise(
			Effect.gen(function* () {
				const firstObserved = yield* Deferred.make<void>();
				const releaseFirst = yield* Deferred.make<void>();
				let nowMs = 0;
				const clockFx = Effect.suspend(() => {
					const observed = nowMs;
					return observed === 200
						? Deferred.succeed(firstObserved, undefined).pipe(
								Effect.andThen(Deferred.await(releaseFirst)),
								Effect.as(observed),
							)
						: Effect.succeed(observed);
				});
				return yield* Effect.gen(function* () {
					yield* prepareJobLineFx();
					yield* startLineFx(props);
					const tick = yield* TickFx;
					nowMs = 200;
					const first = yield* tick.advanceRuntime.pipe(Effect.forkChild);
					yield* Deferred.await(firstObserved);
					nowMs = 500;
					const second = yield* tick.advanceRuntime.pipe(Effect.forkChild);
					yield* Effect.yieldNow;
					yield* Deferred.succeed(releaseFirst, undefined);
					yield* Fiber.join(first);
					yield* Fiber.join(second);
					return yield* readRuntimeFx();
				}).pipe(
					useGameFx({
						config: createJobTestConfig(),
					}),
					Effect.provideService(TickClockFx, clockFx),
				);
			}),
		);

		expect(result.jobs[0]?.remainingMs).toBe(500);
	});
});

describe("runTickRuntimeByFx", () => {
	it("uses one long real-time tick to complete an active job and its whole queued chain", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* prepareJobLineFx();
				const first = yield* startLineFx(props);
				const second = yield* enqueueLineFx(props);
				yield* runTickRuntimeByFx({
					elapsedMs: 2_500,
				});
				return {
					first,
					second,
					runtime: yield* readRuntimeFx(),
				};
			}).pipe(
				useGameFx({
					config: createJobTestConfig(2),
				}),
			),
		);

		expect(result.first.type).toBe("started");
		expect(result.second).toMatchObject(props);
		expect(result.runtime.jobs).toEqual([]);
		expect(result.runtime.jobQueue).toEqual([]);
		expect(result.runtime.items.filter((item) => item.item.uid === "water")).toEqual([]);
		expect(result.runtime.items.filter((item) => item.item.uid === "tool").length).toBe(2);
		expect(
			result.runtime.items.some(
				(item) => item.location.scope === "job" || item.location.scope === "reserved",
			),
		).toBe(false);
	});

	it("retries a blocked queue-only owner on a later fixed step", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* prepareJobLineFx();
				yield* startLineFx(props);
				yield* enqueueLineFx(props);
				yield* removeAvailableWaterFx();

				yield* runTickRuntimeByFx({
					elapsedMs: 1_000,
				});
				const blocked = yield* readRuntimeFx();

				yield* refillBufferedWaterFx();
				yield* runTickRuntimeByFx({
					elapsedMs: 500,
				});
				return {
					blocked,
					resumed: yield* readRuntimeFx(),
				};
			}).pipe(
				useGameFx({
					config: createJobTestConfig(2),
				}),
			),
		);

		expect(result.blocked.jobs).toEqual([]);
		expect(result.blocked.jobQueue).toHaveLength(1);
		expect(result.resumed.jobs).toHaveLength(1);
		expect(result.resumed.jobs[0]?.remainingMs).toBe(800);
		expect(result.resumed.jobQueue).toEqual([]);
	});

	it("keeps remaining time unchanged while a live rule pauses the job", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				const permit = yield* spawnItemFx({
					id: "runtime:permit",
					itemUid: "permit",
					location: {
						scope: "board",
						space: 0,
						position: {
							x: 4,
							y: 0,
						},
					},
				});
				yield* prepareJobLineFx();
				yield* startLineFx(props);
				yield* removeRuntimeItemForTestFx({
					itemId: permit.id,
					revision: permit.revision,
				});
				yield* runTickRuntimeByFx({
					elapsedMs: 500,
				});
				const paused = yield* readRuntimeFx();
				yield* spawnItemFx({
					id: "runtime:permit:return",
					itemUid: "permit",
					location: {
						scope: "board",
						space: 0,
						position: {
							x: 4,
							y: 0,
						},
					},
				});
				yield* runTickRuntimeByFx({
					elapsedMs: 500,
				});
				const resumed = yield* readRuntimeFx();
				return {
					paused,
					resumed,
				};
			}).pipe(
				useGameFx({
					config: createLiveRuleConfig(),
				}),
			),
		);

		expect(result.paused.jobs[0]).toMatchObject({
			remainingMs: 1_000,
		});
		expect(result.resumed.jobs[0]).toMatchObject({
			remainingMs: 500,
		});
	});
});

describe("fixed Tick steps", () => {
	it("admits deliveries for idle queue heads in persisted global queue order", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				const olderOwnerItemId = "runtime:zzz-forge";
				const newerOwnerItemId = "runtime:aaa-forge";
				for (const [id, x] of [
					[
						olderOwnerItemId,
						0,
					],
					[
						newerOwnerItemId,
						4,
					],
				] as const) {
					yield* spawnItemFx({
						id,
						itemUid: "forge",
						location: {
							scope: "board",
							space: 0,
							position: {
								x,
								y: 0,
							},
						},
					});
				}
				yield* spawnItemFx({
					id: "runtime:shared-water",
					itemUid: "water",
					location: {
						scope: "board",
						space: 0,
						position: {
							x: 1,
							y: 0,
						},
					},
				});
				yield* spawnItemFx({
					id: "runtime:shared-tool",
					itemUid: "tool",
					location: {
						scope: "board",
						space: 0,
						position: {
							x: 2,
							y: 0,
						},
					},
				});
				const prepared = yield* readRuntimeFx();
				const stepped = yield* advanceRuntimeStepFx({
					...prepared,
					jobQueue: [
						{
							id: "job:older-global-request",
							ownerItemId: olderOwnerItemId,
							lineUid: props.lineUid,
						},
						{
							id: "job:newer-global-request",
							ownerItemId: newerOwnerItemId,
							lineUid: props.lineUid,
						},
					],
				});
				return stepped.runtime;
			}).pipe(
				useGameFx({
					config: createJobTestConfig(2),
				}),
			),
		);

		expect(result.jobs).toEqual([]);
		expect(result.jobQueue).toEqual([
			{
				id: "job:older-global-request",
				ownerItemId: "runtime:zzz-forge",
				lineUid: props.lineUid,
			},
			{
				id: "job:newer-global-request",
				ownerItemId: "runtime:aaa-forge",
				lineUid: props.lineUid,
			},
		]);
		const deliveries = result.items.filter((item) => item.location.scope === "delivery");
		expect(deliveries).toHaveLength(2);
		expect(
			deliveries.every(
				(item) =>
					item.location.scope === "delivery" &&
					item.location.phase === "outbound" &&
					item.location.target.ownerItemId === "runtime:zzz-forge",
			),
		).toBe(true);
	});

	it("uses one step-start live-rule snapshot regardless of runtime job-array order", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				const runtime = yield* prepareFixedStepRuntimeFx();
				const forward = yield* advanceRuntimeStepFx(runtime);
				const reversed = yield* advanceRuntimeStepFx({
					...runtime,
					jobs: [
						...runtime.jobs,
					].reverse(),
				});
				const next = yield* advanceRuntimeStepFx(forward.runtime);
				const third = yield* advanceRuntimeStepFx(next.runtime);
				return {
					forward: summarizeFixedStepRuntimeFn(forward.runtime),
					next: summarizeFixedStepRuntimeFn(next.runtime),
					reversed: summarizeFixedStepRuntimeFn(reversed.runtime),
					third: summarizeFixedStepRuntimeFn(third.runtime),
				};
			}).pipe(
				useGameFx({
					config: createFixedStepTestConfig(),
				}),
			),
		);

		expect(result.forward).toEqual({
			dependentRemainingMs: 400,
			enablerActive: true,
			permitQuantity: 0,
		});
		expect(result.reversed).toEqual(result.forward);
		expect(result.next).toEqual({
			dependentRemainingMs: 400,
			enablerActive: false,
			permitQuantity: 1,
		});
		expect(result.third).toEqual({
			dependentRemainingMs: 300,
			enablerActive: false,
			permitQuantity: 1,
		});
	});

	it("matches one long elapsed advancement with equivalent fixed-step calls", () => {
		const run = (elapsedParts: readonly number[]) =>
			Effect.runSync(
				Effect.gen(function* () {
					yield* prepareFixedStepRuntimeFx();
					for (const elapsedMs of elapsedParts) {
						yield* runTickRuntimeByFx({
							elapsedMs,
						});
					}
					return summarizeFixedStepRuntimeFn(yield* readRuntimeFx());
				}).pipe(
					useGameFx({
						config: createFixedStepTestConfig(),
					}),
				),
			);

		expect(
			run([
				400,
			]),
		).toEqual(
			run([
				200,
				200,
			]),
		);
	});
});
