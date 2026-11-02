import { constantConditions } from "~test/condition/support/constantConditions";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { startFx } from "~/game-start/fx/startFx";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Clock, Deferred, Effect, Fiber } from "effect";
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
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { wakeTickAfterFx } from "~test/game-tick/support/wakeTickAfterFx";
import { TickClockFx } from "~/game-tick/context/TickClockFx";
import { TickFx } from "~/game-tick/service/TickFx";
import { createJobTestConfig, prepareJobLineFx } from "~test/production-job/support/jobTestConfig";
import { existsWhen } from "~test/production-job/support/lineTestRuntime";
import {
	createFixedStepTestConfig,
	prepareFixedStepRuntimeFx,
	summarizeFixedStepRuntimeFn,
} from "~test/game-tick/support/fixedStepTestRuntime";

const props = {
	ownerItemId: "runtime:forge",
	executionUid: readItemLineUseUidFn({
		type: "production",
		uid: "line:forge:run",
	}),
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
				space: readSpaceInstanceIdFn({
					spaceUid: "home",
				}),
				position: {
					x: 3,
					y: 0,
				},
			},
		});
		yield* bufferInputMaterialForTestFx({
			ownerItemId: props.ownerItemId,
			executionUid: props.executionUid,
			inputIndex: 0,
			sourceItemId: water.id,
			sourceItemRevision: water.revision,
		});
	}
});

const createLiveRuleConfig = () => {
	const base = createJobTestConfig(2);
	const forge = base.items.forge;
	const localLogic = {
		ruleSets: [
			...constantConditions.ruleSets,
			{
				uid: "ruleset:fixture:runTickRuntimeFx:0:enable",
				title: "enable gate",
				rules: [
					{
						...existsWhen("permit"),
						not: false,
					},
				],
			},
		],
		conditions: [
			...constantConditions.conditions,
			{
				uid: "condition:fixture:runTickRuntimeFx:0:enable",
				title: "enable gate",
				ruleSets: [
					{
						ruleSetUid: "ruleset:fixture:runTickRuntimeFx:0:enable",
						not: false,
					},
				],
			},
		],
	} satisfies Pick<ItemSchema.Type, "ruleSets" | "conditions">;

	return GameConfigSchema.parse({
		...base,
		items: {
			...base.items,
			permit: {
				...constantConditions,
				...base.items.tool,
				uid: "permit",
				title: "Permit",
				description: "Keeps the forge enabled.",

				...localLogic,
			},
			forge: {
				...constantConditions,
				...forge,
				lines: forge.lines.map((line) => ({
					...line,
					enable: "condition:fixture:runTickRuntimeFx:0:enable",
				})),

				...localLogic,
			},
		},
	});
};

describe("TickFx automatic pacing", () => {
	it("advances one step after a missing host interval without retaining fractional debt", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* prepareJobLineFx();
				yield* startLineFx(props);
				yield* wakeTickAfterFx({
					elapsedMs: 6 * 60 * 60 * 1000 + 99,
				});
				const afterGap = yield* readRuntimeFx();
				yield* wakeTickAfterFx({
					elapsedMs: 0,
				});
				const afterRepeatedWake = yield* readRuntimeFx();
				yield* wakeTickAfterFx({
					elapsedMs: 99,
				});
				const beforeNextStep = yield* readRuntimeFx();
				yield* wakeTickAfterFx({
					elapsedMs: 1,
				});
				return {
					afterGap,
					afterRepeatedWake,
					beforeNextStep,
					afterNextStep: yield* readRuntimeFx(),
				};
			}).pipe(
				useGameFx({
					config: createJobTestConfig(2, 60 * 60 * 1000),
				}),
			),
		);
		expect(result.afterGap.jobs[0]?.remainingMs).toBe(60 * 60 * 1000 - 100);
		expect(result.afterRepeatedWake).toBe(result.afterGap);
		expect(result.beforeNextStep).toBe(result.afterGap);
		expect(result.afterNextStep.jobs[0]?.remainingMs).toBe(60 * 60 * 1000 - 200);
	});
	it("accumulates wall time until the exact fixed-step boundary", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* prepareJobLineFx();
				yield* startLineFx(props);
				yield* wakeTickAfterFx({
					elapsedMs: 99,
				});
				const beforeBoundary = yield* readRuntimeFx();
				yield* wakeTickAfterFx({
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
	it("paces from the local monotonic clock even when the wall clock moves backwards", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* prepareJobLineFx();
				yield* startLineFx(props);
				const clock = yield* Clock.Clock;
				return yield* Effect.gen(function* () {
					yield* wakeTickAfterFx({
						elapsedMs: 99,
					});
					const before = yield* readRuntimeFx();
					yield* wakeTickAfterFx({
						elapsedMs: 1,
					});
					return {
						before,
						after: yield* readRuntimeFx(),
					};
				}).pipe(
					Effect.provideService(Clock.Clock, {
						...clock,
						currentTimeMillis: Effect.succeed(-1_000_000),
						currentTimeMillisUnsafe: () => -1_000_000,
					}),
				);
			}).pipe(
				useGameFx({
					config: createJobTestConfig(),
				}),
			),
		);
		expect(result.before.jobs[0]?.remainingMs).toBe(1_000);
		expect(result.after.jobs[0]?.remainingMs).toBe(900);
	});

	it("publishes world time in an idle Runtime and keeps advancing after an external command", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* startFx();
				const beforeIdle = yield* (yield* CommittedTransitionsFx).read;
				yield* wakeTickAfterFx({
					elapsedMs: 200,
				});
				yield* wakeTickAfterFx({
					elapsedMs: 2_000,
				});
				const afterIdle = yield* (yield* CommittedTransitionsFx).read;

				yield* prepareJobLineFx();
				yield* startLineFx(props);
				const afterCommand = yield* (yield* CommittedTransitionsFx).read;
				yield* wakeTickAfterFx({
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

		expect(result.afterIdle.runtime.time).toBe(result.beforeIdle.runtime.time + 0.075);
		expect(result.afterIdle.runtime.items).toBe(result.beforeIdle.runtime.items);
		expect(result.afterIdle.sequence).toBe(result.beforeIdle.sequence + 2);
		expect(result.afterRearmedTick.sequence).toBe(result.afterCommand.sequence + 1);
		expect(result.afterRearmedTick.runtime.jobs[0]?.remainingMs).toBe(900);
	});

	it("serializes concurrent wakes without admitting the same cadence slot twice", async () => {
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
					const second = yield* tick.advanceRuntime.pipe(Effect.forkChild);
					yield* Effect.yieldNow;
					yield* Deferred.succeed(releaseFirst, undefined);
					yield* Fiber.join(first);
					yield* Fiber.join(second);
					const concurrent = yield* readRuntimeFx();
					nowMs = 500;
					yield* tick.advanceRuntime;
					const later = yield* readRuntimeFx();
					yield* tick.advanceRuntime;
					return {
						concurrent,
						later,
						repeated: yield* readRuntimeFx(),
					};
				}).pipe(
					useGameFx({
						config: createJobTestConfig(),
					}),
					Effect.provideService(TickClockFx, clockFx),
				);
			}),
		);

		expect(result.concurrent.jobs[0]?.remainingMs).toBe(900);
		expect(result.later.jobs[0]?.remainingMs).toBe(800);
		expect(result.repeated).toBe(result.later);
	});
});

describe("explicit runtime advancement", () => {
	it("retains a ten-minute manual simulation budget in one atomic commit", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* prepareJobLineFx();
				yield* startLineFx(props);
				const transitions = yield* CommittedTransitionsFx;
				const before = yield* transitions.read;
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 600_000,
				});
				return {
					before,
					after: yield* transitions.read,
				};
			}).pipe(
				useGameFx({
					config: createJobTestConfig(2, 60 * 60 * 1000),
				}),
			),
		);
		expect(result.after.sequence).toBe(result.before.sequence + 1);
		expect(result.after.simulationElapsedMs).toBe(600_000);
		expect(result.after.runtime.jobs[0]?.remainingMs).toBe(50 * 60 * 1000);
		expect(result.after.runtime.time).toBe(result.before.runtime.time + 225);
	});
	it("uses one explicit simulation budget to complete an active job and its whole queued chain", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* prepareJobLineFx();
				const first = yield* startLineFx(props);
				const second = yield* enqueueLineFx(props);
				yield* advanceRuntimeElapsedFx({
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

				yield* advanceRuntimeElapsedFx({
					elapsedMs: 1_000,
				});
				const blocked = yield* readRuntimeFx();

				yield* refillBufferedWaterFx();
				yield* advanceRuntimeElapsedFx({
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
						space: readSpaceInstanceIdFn({
							spaceUid: "home",
						}),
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
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 500,
				});
				const paused = yield* readRuntimeFx();
				yield* spawnItemFx({
					id: "runtime:permit:return",
					itemUid: "permit",
					location: {
						scope: "board",
						space: readSpaceInstanceIdFn({
							spaceUid: "home",
						}),
						position: {
							x: 4,
							y: 0,
						},
					},
				});
				yield* advanceRuntimeElapsedFx({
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
});
